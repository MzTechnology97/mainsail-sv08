<template>
    <v-dialog v-model="showDialog" max-width="560" scrollable :fullscreen="isMobile">
        <v-card v-if="slotData" class="ace-sd">
            <v-card-title>
                <v-icon class="mr-2">{{ mdiPencil }}</v-icon>
                <span>ACE slot {{ slotData.index + 1 }} (T{{ slotData.tool }})</span>
                <v-spacer />
                <v-btn icon aria-label="Close" @click="close">
                    <v-icon>{{ mdiClose }}</v-icon>
                </v-btn>
            </v-card-title>
            <v-divider />
            <v-card-text class="pt-4">
                <v-alert v-if="slotData.rfid && slotData.sku" dense text type="info" class="mb-4">
                    RFID tag: {{ [slotData.brand, slotData.sku].filter(Boolean).join(' ') }}
                </v-alert>
                <v-select
                    v-model="profileId"
                    :items="profileItems"
                    label="Library profile"
                    hint="Fills the fields below; you can still change them"
                    persistent-hint
                    clearable
                    outlined
                    dense
                    class="mb-4"
                    @change="applyProfile" />
                <v-combobox v-model="material" :items="materials" label="Material" outlined dense />
                <v-text-field
                    v-model.number="temp"
                    type="number"
                    min="1"
                    max="300"
                    suffix="°C"
                    label="Nozzle temperature"
                    outlined
                    dense />
                <v-text-field
                    v-model="preset"
                    label="Slicer filament preset (optional)"
                    hint="Sent as FILAMENT_SETTINGS_ID, shown to OrcaSlicer through lane_data"
                    persistent-hint
                    outlined
                    dense
                    class="mb-4" />
                <cfs-color-picker v-model="color" label="Color" />
                <v-alert v-if="error" dense text type="error" class="mt-4 mb-0">{{ error }}</v-alert>
            </v-card-text>
            <v-divider />
            <v-card-actions class="flex-wrap">
                <v-btn text color="warning" @click="markEmpty">
                    <v-icon left>{{ mdiTrayRemove }}</v-icon>
                    Mark empty
                </v-btn>
                <v-spacer />
                <v-btn text :disabled="!canSave" @click="saveToLibrary">
                    <v-icon left>{{ mdiDatabase }}</v-icon>
                    Save to library
                </v-btn>
                <v-btn color="primary" text :disabled="!canSave" @click="save">
                    <v-icon left>{{ mdiContentSave }}</v-icon>
                    Assign
                </v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<script lang="ts">
import { Component, Mixins, Prop, VModel, Watch } from 'vue-property-decorator'
import { mdiClose, mdiContentSave, mdiDatabase, mdiPencil, mdiTrayRemove } from '@mdi/js'
import BaseMixin from '@/components/mixins/base'
import CfsColorPicker from '@/components/cfs/CfsColorPicker.vue'
import { AceFilament, AceSlot } from '@/types/ace'
import {
    ACE_MATERIALS,
    aceDefaultTemp,
    aceFilamentLabel,
    aceNewFilamentId,
    aceRgbToHex,
    aceSetSlotCommand,
} from '@/plugins/aceHelpers'

@Component({ components: { CfsColorPicker } })
export default class AceSlotDialog extends Mixins(BaseMixin) {
    @VModel({ type: Boolean }) showDialog!: boolean
    @Prop({ type: Object, default: null }) readonly slotData!: AceSlot | null
    @Prop({ type: Array, default: () => [] }) readonly library!: AceFilament[]

    mdiClose = mdiClose
    mdiContentSave = mdiContentSave
    mdiDatabase = mdiDatabase
    mdiPencil = mdiPencil
    mdiTrayRemove = mdiTrayRemove

    profileId: string | null = null
    material = ''
    temp = 210
    color = '#FFFFFF'
    preset = ''
    error = ''
    // Set while a profile fills the form, so the material watcher keeps the profile temperature.
    applying = false

    get materials(): string[] {
        return [...new Set([...ACE_MATERIALS, ...this.library.map((f) => f.material)])]
    }

    get profileItems() {
        return this.library.map((f) => ({ value: f.id, text: `${aceFilamentLabel(f)} · ${f.temp}°C` }))
    }

    get canSave(): boolean {
        return !!(this.material ?? '').trim() && this.temp >= 1 && this.temp <= 300
    }

    @Watch('showDialog')
    onOpen(open: boolean): void {
        if (!open || !this.slotData) return
        const s = this.slotData
        const known = !!s.material && s.material !== 'Unknown' && s.temp > 0
        this.applying = true
        this.profileId = null
        this.material = known ? s.material : ''
        this.temp = known ? s.temp : 210
        this.color = s.status === 'empty' ? '#FFFFFF' : aceRgbToHex(s.color)
        this.preset = s.custom_name ?? ''
        this.error = ''
        this.$nextTick(() => (this.applying = false))
    }

    @Watch('material')
    onMaterial(value: string, old: string): void {
        // A material typed by hand gets its usual temperature.
        if (!this.applying && value && value !== old) this.temp = aceDefaultTemp(value)
    }

    applyProfile(id: string | null): void {
        const f = this.library.find((p) => p.id === id)
        if (!f) return
        this.applying = true
        this.material = f.material
        this.temp = f.temp
        this.color = f.color
        this.preset = f.preset ?? ''
        this.$nextTick(() => (this.applying = false))
    }

    save(): void {
        if (!this.slotData) return
        try {
            const cmd = aceSetSlotCommand(this.slotData.tool, {
                material: this.material,
                color: this.color,
                temp: this.temp,
                preset: this.preset,
            })
            this.send(cmd)
            this.close()
        } catch (e) {
            this.error = (e as Error).message
        }
    }

    saveToLibrary(): void {
        const library = [...this.library]
        library.push({
            id: aceNewFilamentId(library),
            brand: this.slotData?.brand ?? '',
            name: '',
            material: (this.material ?? '').trim(),
            color: this.color,
            temp: Math.round(this.temp),
            preset: (this.preset ?? '').trim(),
            rfidSkus: this.slotData?.rfid && this.slotData.sku ? [this.slotData.sku] : [],
        })
        this.$store.dispatch('gui/saveSetting', { name: 'ace.filaments', value: library })
        this.$toast.success('Profile saved to the ACE library')
    }

    markEmpty(): void {
        if (!this.slotData) return
        this.send(`ACE_SET_SLOT T=${this.slotData.tool} EMPTY=1`)
        this.close()
    }

    send(command: string): void {
        this.$store.dispatch('server/addEvent', { message: command, type: 'command' })
        this.$socket.emit('printer.gcode.script', { script: command }, { loading: `ace_slot_${this.slotData?.tool}` })
    }

    close(): void {
        this.showDialog = false
    }
}
</script>
