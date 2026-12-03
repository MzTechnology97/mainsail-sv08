<template>
    <v-dialog v-model="showDialog" max-width="720" scrollable :fullscreen="isMobile">
        <v-card class="ace-lib">
            <v-card-title>
                <v-icon class="mr-2">{{ mdiDatabase }}</v-icon>
                <span>{{ editing ? (editing.isNew ? 'New filament profile' : 'Edit filament profile') : 'ACE filament library' }}</span>
                <v-spacer />
                <v-btn icon aria-label="Close" @click="close">
                    <v-icon>{{ mdiClose }}</v-icon>
                </v-btn>
            </v-card-title>
            <v-divider />

            <!-- list -->
            <v-card-text v-if="!editing" class="pt-3">
                <p class="text--secondary mb-3">
                    Profiles fill an ACE slot in one click. Add the RFID SKU of a spool (e.g. Bambu Lab "A01-K1") to
                    a profile: when the ACE reads that tag, the panel offers to apply the profile with the right
                    temperature instead of the one decoded from the tag.
                </p>
                <v-text-field
                    v-model="search"
                    :prepend-inner-icon="mdiMagnify"
                    label="Search"
                    clearable
                    outlined
                    dense
                    hide-details
                    class="mb-2" />
                <v-list v-if="filtered.length" dense>
                    <v-list-item v-for="f in filtered" :key="f.id" @click="edit(f)">
                        <v-list-item-avatar size="28">
                            <div class="ace-lib-dot" :style="{ background: f.color }" />
                        </v-list-item-avatar>
                        <v-list-item-content>
                            <v-list-item-title>{{ label(f) }}</v-list-item-title>
                            <v-list-item-subtitle>
                                {{ f.material }} · {{ f.temp }}°C
                                <template v-if="f.preset">· {{ f.preset }}</template>
                                <template v-if="(f.rfidSkus || []).length">· RFID {{ f.rfidSkus.join(', ') }}</template>
                            </v-list-item-subtitle>
                        </v-list-item-content>
                        <v-list-item-action>
                            <v-btn icon small aria-label="Delete profile" @click.stop="remove(f)">
                                <v-icon small>{{ mdiDelete }}</v-icon>
                            </v-btn>
                        </v-list-item-action>
                    </v-list-item>
                </v-list>
                <p v-else class="text-center text--secondary my-6">No profiles yet.</p>
            </v-card-text>

            <!-- editor -->
            <v-card-text v-else class="pt-4">
                <v-row dense>
                    <v-col cols="12" sm="6">
                        <v-combobox v-model="editing.brand" :items="brands" label="Brand" outlined dense />
                    </v-col>
                    <v-col cols="12" sm="6">
                        <v-text-field v-model="editing.name" label="Name (e.g. PLA Matte Ivory)" outlined dense />
                    </v-col>
                    <v-col cols="12" sm="6">
                        <v-combobox v-model="editing.material" :items="materials" label="Material" outlined dense />
                    </v-col>
                    <v-col cols="12" sm="6">
                        <v-text-field
                            v-model.number="editing.temp"
                            type="number"
                            min="1"
                            max="300"
                            suffix="°C"
                            label="Nozzle temperature"
                            outlined
                            dense />
                    </v-col>
                    <v-col cols="12">
                        <v-text-field
                            v-model="editing.preset"
                            label="Slicer filament preset (optional)"
                            outlined
                            dense />
                    </v-col>
                    <v-col cols="12">
                        <v-combobox
                            v-model="editing.rfidSkus"
                            label="RFID SKUs"
                            hint="Press Enter after each SKU"
                            persistent-hint
                            multiple
                            small-chips
                            deletable-chips
                            outlined
                            dense />
                    </v-col>
                    <v-col cols="12">
                        <cfs-color-picker v-model="editing.color" label="Color" />
                    </v-col>
                </v-row>
                <v-alert v-if="error" dense text type="error" class="mt-2 mb-0">{{ error }}</v-alert>
            </v-card-text>

            <v-divider />
            <v-card-actions>
                <template v-if="!editing">
                    <v-spacer />
                    <v-btn color="primary" text @click="create()">
                        <v-icon left>{{ mdiPlus }}</v-icon>
                        New profile
                    </v-btn>
                </template>
                <template v-else>
                    <v-btn text @click="editing = null">Back</v-btn>
                    <v-spacer />
                    <v-btn color="primary" text @click="save">
                        <v-icon left>{{ mdiContentSave }}</v-icon>
                        Save
                    </v-btn>
                </template>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<script lang="ts">
import { Component, Mixins, Prop, VModel, Watch } from 'vue-property-decorator'
import { mdiClose, mdiContentSave, mdiDatabase, mdiDelete, mdiMagnify, mdiPlus } from '@mdi/js'
import BaseMixin from '@/components/mixins/base'
import CfsColorPicker from '@/components/cfs/CfsColorPicker.vue'
import { AceFilament } from '@/types/ace'
import { ACE_MATERIALS, aceDefaultTemp, aceFilamentLabel, aceNewFilamentId, aceNormalizeSku } from '@/plugins/aceHelpers'

type EditingProfile = AceFilament & { isNew: boolean }

@Component({ components: { CfsColorPicker } })
export default class AceFilamentLibraryDialog extends Mixins(BaseMixin) {
    @VModel({ type: Boolean }) showDialog!: boolean
    /** Opens straight into a new profile with these values (e.g. from an unknown RFID tag). */
    @Prop({ type: Object, default: null }) readonly prefill!: Partial<AceFilament> | null

    mdiClose = mdiClose
    mdiContentSave = mdiContentSave
    mdiDatabase = mdiDatabase
    mdiDelete = mdiDelete
    mdiMagnify = mdiMagnify
    mdiPlus = mdiPlus

    search = ''
    editing: EditingProfile | null = null
    error = ''

    get library(): AceFilament[] {
        return this.$store.state.gui.ace?.filaments ?? []
    }

    get filtered(): AceFilament[] {
        const q = (this.search ?? '').trim().toLowerCase()
        const list = [...this.library].sort((a, b) => this.label(a).localeCompare(this.label(b)))
        if (!q) return list
        return list.filter((f) =>
            [f.brand, f.name, f.material, f.preset, ...(f.rfidSkus ?? [])].join(' ').toLowerCase().includes(q)
        )
    }

    get brands(): string[] {
        return [...new Set(this.library.map((f) => f.brand).filter(Boolean))].sort()
    }

    get materials(): string[] {
        return [...new Set([...ACE_MATERIALS, ...this.library.map((f) => f.material)])]
    }

    label(f: AceFilament): string {
        return aceFilamentLabel(f) || f.material
    }

    @Watch('showDialog')
    onOpen(open: boolean): void {
        this.error = ''
        this.search = ''
        this.editing = null
        if (open && this.prefill) this.create(this.prefill)
    }

    create(values: Partial<AceFilament> = {}): void {
        const material = values.material ?? 'PLA'
        this.error = ''
        this.editing = {
            id: aceNewFilamentId(this.library),
            brand: values.brand ?? '',
            name: values.name ?? '',
            material,
            color: values.color ?? '#FFFFFF',
            temp: values.temp && values.temp > 0 && values.temp <= 300 ? values.temp : aceDefaultTemp(material),
            preset: values.preset ?? '',
            rfidSkus: values.rfidSkus ?? [],
            isNew: true,
        }
    }

    edit(f: AceFilament): void {
        this.error = ''
        this.editing = { ...f, rfidSkus: [...(f.rfidSkus ?? [])], isNew: false }
    }

    save(): void {
        const e = this.editing
        if (!e) return
        const material = (e.material ?? '').trim()
        const temp = Math.round(Number(e.temp))
        if (!material) return void (this.error = 'Material is required')
        if (!(temp >= 1 && temp <= 300)) return void (this.error = 'Temperature must be 1-300 °C')

        const skus = [...new Set((e.rfidSkus ?? []).map(aceNormalizeSku).filter(Boolean))]
        const clash = this.library.find(
            (f) => f.id !== e.id && (f.rfidSkus ?? []).some((s) => skus.includes(aceNormalizeSku(s)))
        )
        if (clash) return void (this.error = `RFID SKU already used by "${this.label(clash)}"`)

        const profile: AceFilament = {
            id: e.id,
            brand: (e.brand ?? '').trim(),
            name: (e.name ?? '').trim(),
            material,
            color: (e.color ?? '#FFFFFF').toUpperCase(),
            temp,
            preset: (e.preset ?? '').trim(),
            rfidSkus: skus,
        }
        const library = this.library.filter((f) => f.id !== e.id)
        library.push(profile)
        this.store(library)
        this.editing = null
    }

    remove(f: AceFilament): void {
        if (!confirm(`Delete "${this.label(f)}" from the ACE library?`)) return
        this.store(this.library.filter((p) => p.id !== f.id))
    }

    store(library: AceFilament[]): void {
        this.$store.dispatch('gui/saveSetting', { name: 'ace.filaments', value: library })
    }

    close(): void {
        this.showDialog = false
    }
}
</script>

<style scoped>
.ace-lib-dot {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 1px solid rgba(128, 128, 128, 0.5);
}
</style>
