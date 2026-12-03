<template>
    <panel v-if="showPanel" :icon="mdiTrayFull" :title="title" :collapsible="true" card-class="ace-panel">
        <template #buttons>
            <v-btn icon tile title="Filament library" aria-label="Filament library" @click="openLibrary()">
                <v-icon>{{ mdiDatabase }}</v-icon>
            </v-btn>
            <v-btn
                icon
                tile
                :disabled="!canUnload"
                :loading="loadings.includes('ace_unload')"
                title="Unload filament to the ACE"
                aria-label="Unload filament to the ACE"
                @click="unload">
                <v-icon>{{ mdiEject }}</v-icon>
            </v-btn>
            <v-menu :offset-y="true" :close-on-content-click="false" left>
                <template #activator="{ on, attrs }">
                    <v-btn icon tile title="ACE settings" aria-label="ACE settings" v-bind="attrs" v-on="on">
                        <v-icon>{{ mdiCog }}</v-icon>
                    </v-btn>
                </template>
                <v-list dense min-width="280">
                    <v-list-item>
                        <v-switch
                            :input-value="aceProOn"
                            label="ACE Pro enabled"
                            hide-details
                            class="mt-0"
                            @change="setPin('ACE_Pro', $event)" />
                    </v-list-item>
                    <v-list-item>
                        <v-switch
                            :input-value="endlessOn"
                            label="Endless spool"
                            hide-details
                            class="mt-0"
                            @change="setEndless($event)" />
                    </v-list-item>
                    <v-list-item>
                        <v-select
                            :value="manager.endless_spool_match_mode"
                            :items="endlessModes"
                            label="Endless spool match"
                            hide-details
                            dense
                            outlined
                            class="my-2"
                            @change="send(`ACE_SET_ENDLESS_SPOOL_MODE MODE=${$event}`, 'ace_mode')" />
                    </v-list-item>
                    <v-list-item v-for="inst in instances" :key="'rfid' + inst.instance">
                        <v-switch
                            :input-value="!!inst.rfid_sync_enabled"
                            :label="instances.length > 1 ? `RFID sync (ACE ${inst.instance})` : 'RFID sync'"
                            hint="Not persistent: [ace] rfid_inventory_sync_enabled applies again after a restart"
                            persistent-hint
                            class="mt-0"
                            @change="setRfidSync(inst.instance, $event)" />
                    </v-list-item>
                </v-list>
            </v-menu>
        </template>

        <v-card-text class="pt-2">
            <v-alert v-if="!aceProOn" dense text type="info" class="mb-3">
                ACE Pro is off: the toolhead sensors work on their own and the ACE is not used.
            </v-alert>
            <div v-if="manager.toolchange_in_progress" class="ace-phase mb-2">
                <v-progress-circular indeterminate size="16" width="2" class="mr-2" />
                Tool change to T{{ manager.target_index }}: {{ manager.toolchange_phase || 'starting' }}
            </div>

            <div v-for="inst in instances" :key="inst.instance" class="ace-unit">
                <div class="ace-unit-head">
                    <span class="font-weight-bold">
                        {{ instances.length > 1 ? `ACE ${inst.instance}` : 'ACE Pro' }}
                    </span>
                    <v-chip x-small :color="inst.connection_state === 'connected' ? 'success' : 'error'" class="ml-2">
                        {{ inst.connection_state || 'unknown' }}
                    </v-chip>
                    <v-spacer />
                    <span class="text--secondary text-caption">
                        {{ inst.firmware }}
                        <template v-if="inst.temp !== undefined">· {{ inst.temp }}°C</template>
                        <template v-if="inst.humidity !== undefined">· {{ inst.humidity }}%</template>
                    </span>
                </div>

                <div v-if="hasRfidJobs(inst)" class="d-flex align-center flex-wrap mb-2">
                    <v-btn
                        small
                        text
                        :disabled="!canScanRfid(inst)"
                        :loading="loadings.includes(`ace_rfid_scan_${inst.instance}`)"
                        @click="scanRfid(inst)">
                        <v-icon small left>{{ mdiNfcVariant }}</v-icon>
                        Scan all RFID
                    </v-btn>
                    <v-btn small text @click="send(`ACE_RFID_STATUS INSTANCE=${inst.instance}`, 'ace_rfid_status')">
                        Status
                    </v-btn>
                    <span class="text-caption text--secondary">{{ rfidJobSummary(inst) }}</span>
                </div>

                <div class="ace-slots">
                    <div
                        v-for="slot in inst.slots"
                        :key="slot.tool"
                        class="ace-slot"
                        :class="{
                            'ace-slot--loaded': slot.tool === manager.current_index,
                            'ace-slot--empty': slot.status === 'empty',
                        }">
                        <div class="ace-slot-top">
                            <div
                                class="ace-swatch"
                                :style="{ background: slot.status === 'empty' ? 'transparent' : hex(slot) }" />
                            <span class="font-weight-bold">T{{ slot.tool }}</span>
                            <v-spacer />
                            <v-icon v-if="slot.rfid" small title="RFID tag">{{ mdiNfcVariant }}</v-icon>
                        </div>
                        <div class="ace-slot-material">{{ slotMaterial(slot) }}</div>
                        <div class="text-caption text--secondary">
                            <template v-if="slot.status !== 'empty' && slot.temp > 0">{{ slot.temp }}°C ·</template>
                            {{ slot.tool === manager.current_index ? 'loaded' : slot.status }}
                        </div>
                        <div v-if="slot.rfid && slot.sku" class="text-caption text--secondary ace-ellipsis">
                            {{ [slot.brand, slot.sku].filter(Boolean).join(' ') }}
                        </div>
                        <div class="ace-slot-actions">
                            <v-btn
                                v-if="hasRfidJobs(inst)"
                                icon
                                small
                                :disabled="!canScanRfid(inst) || slot.status !== 'ready'"
                                :title="`Scan RFID T${slot.tool}`"
                                :aria-label="`Scan RFID T${slot.tool}`"
                                @click="scanRfid(inst, slot.index)">
                                <v-icon small>{{ mdiNfcVariant }}</v-icon>
                            </v-btn>
                            <v-btn
                                icon
                                small
                                :disabled="!canLoad(slot)"
                                :loading="loadings.includes(`ace_load_${slot.tool}`)"
                                :title="`Load T${slot.tool}`"
                                :aria-label="`Load T${slot.tool}`"
                                @click="load(slot)">
                                <v-icon small>{{ mdiDownload }}</v-icon>
                            </v-btn>
                            <v-btn
                                icon
                                small
                                :loading="loadings.includes(`ace_slot_${slot.tool}`)"
                                :title="`Edit T${slot.tool}`"
                                :aria-label="`Edit T${slot.tool}`"
                                @click="editSlot(slot)">
                                <v-icon small>{{ mdiPencil }}</v-icon>
                            </v-btn>
                            <v-btn
                                v-if="rfidNeedsApply(slot)"
                                icon
                                small
                                color="primary"
                                :title="`Apply library profile: ${profileLabel(rfidProfile(slot))}`"
                                aria-label="Apply library profile"
                                @click="applyProfile(slot, rfidProfile(slot))">
                                <v-icon small>{{ mdiCheck }}</v-icon>
                            </v-btn>
                            <v-btn
                                v-else-if="slot.rfid && slot.sku && !rfidProfile(slot)"
                                icon
                                small
                                title="Unknown RFID tag: add it to the library"
                                aria-label="Add RFID tag to the library"
                                @click="addTagToLibrary(slot)">
                                <v-icon small>{{ mdiPlus }}</v-icon>
                            </v-btn>
                        </div>
                    </div>
                </div>

                <!-- dryer -->
                <div class="ace-dryer">
                    <div class="d-flex align-center mb-2">
                        <v-icon small class="mr-1" :color="dryer(inst).status === 'drying' ? 'warning' : ''">
                            {{ mdiHeatWave }}
                        </v-icon>
                        <span class="font-weight-bold">Dryer</span>
                        <v-spacer />
                        <template v-if="dryer(inst).status === 'drying'">
                            <span class="text-caption mr-2">
                                {{ inst.temp }}/{{ dryer(inst).target_temp }}°C · {{ remaining(inst) }} left
                            </span>
                            <v-btn
                                small
                                text
                                color="error"
                                :loading="loadings.includes(`ace_dry_${inst.instance}`)"
                                @click="send(`ACE_STOP_DRYING INSTANCE=${inst.instance}`, `ace_dry_${inst.instance}`)">
                                <v-icon left small>{{ mdiStop }}</v-icon>
                                Stop
                            </v-btn>
                        </template>
                        <span
                            v-else
                            class="text-caption"
                            :class="dryerError(inst) ? 'error--text font-weight-bold' : 'text--secondary'">
                            {{ dryerError(inst) ? `Error: ${dryer(inst).status}` : dryer(inst).status || 'stop' }}
                        </span>
                    </div>
                    <template v-if="dryer(inst).status !== 'drying'">
                        <div class="ace-dry-presets">
                            <v-btn
                                v-for="p in dryPresets"
                                :key="p.material"
                                small
                                outlined
                                :disabled="!aceProOn || p.temp > maxDryTemp(inst)"
                                :title="`${p.temp}°C for ${p.duration / 60} h`"
                                @click="startDrying(inst, p.temp, p.duration)">
                                {{ p.material }}
                            </v-btn>
                        </div>
                        <div class="d-flex align-center mt-2">
                            <v-text-field
                                v-model.number="customTemp"
                                type="number"
                                min="35"
                                :max="maxDryTemp(inst)"
                                suffix="°C"
                                label="Temp"
                                dense
                                outlined
                                hide-details
                                class="mr-2 ace-dry-field" />
                            <v-text-field
                                v-model.number="customDuration"
                                type="number"
                                min="10"
                                max="1440"
                                suffix="min"
                                label="Time"
                                dense
                                outlined
                                hide-details
                                class="mr-2 ace-dry-field" />
                            <v-btn
                                small
                                color="primary"
                                :disabled="!aceProOn || !customDryValid(inst)"
                                :loading="loadings.includes(`ace_dry_${inst.instance}`)"
                                @click="startDrying(inst, customTemp, customDuration)">
                                Start
                            </v-btn>
                        </div>
                    </template>
                </div>
            </div>
        </v-card-text>

        <ace-slot-dialog v-model="slotDialog" :slot-data="slotDialogSlot" :library="library" />
        <ace-filament-library-dialog v-model="libraryDialog" :prefill="libraryPrefill" />
    </panel>
</template>

<script lang="ts">
import { Component, Mixins } from 'vue-property-decorator'
import {
    mdiCheck,
    mdiCog,
    mdiDatabase,
    mdiDownload,
    mdiEject,
    mdiHeatWave,
    mdiNfcVariant,
    mdiPencil,
    mdiPlus,
    mdiStop,
    mdiTrayFull,
} from '@mdi/js'
import BaseMixin from '@/components/mixins/base'
import Panel from '@/components/ui/Panel.vue'
import AceSlotDialog from '@/components/dialogs/AceSlotDialog.vue'
import AceFilamentLibraryDialog from '@/components/dialogs/AceFilamentLibraryDialog.vue'
import { AceDryerStatus, AceFilament, AceInstanceState, AceManagerState, AceSlot } from '@/types/ace'
import {
    ACE_DRY_PRESETS,
    aceDryerRemainSeconds,
    aceFilamentLabel,
    aceFindBySku,
    aceFormatDuration,
    aceRgbToHex,
    aceSetSlotCommand,
    aceSlotDiffersFrom,
} from '@/plugins/aceHelpers'

@Component({ components: { Panel, AceSlotDialog, AceFilamentLibraryDialog } })
export default class AcePanel extends Mixins(BaseMixin) {
    mdiCheck = mdiCheck
    mdiCog = mdiCog
    mdiDatabase = mdiDatabase
    mdiDownload = mdiDownload
    mdiEject = mdiEject
    mdiHeatWave = mdiHeatWave
    mdiNfcVariant = mdiNfcVariant
    mdiPencil = mdiPencil
    mdiPlus = mdiPlus
    mdiStop = mdiStop
    mdiTrayFull = mdiTrayFull

    dryPresets = ACE_DRY_PRESETS
    endlessModes = [
        { value: 'exact', text: 'Same material and color' },
        { value: 'material', text: 'Same material' },
        { value: 'next', text: 'Next loaded slot' },
    ]

    customTemp = 45
    customDuration = 240
    slotDialog = false
    slotDialogSlot: AceSlot | null = null
    libraryDialog = false
    libraryPrefill: Partial<AceFilament> | null = null

    get showPanel(): boolean {
        return this.klipperReadyForGui && 'ace' in this.$store.state.printer
    }

    get title(): string {
        return 'ACE Pro'
    }

    get manager(): AceManagerState {
        return this.$store.state.printer.ace ?? {}
    }

    get instances(): AceInstanceState[] {
        const count = Number(this.manager.ace_instances) || 1
        const list: AceInstanceState[] = []
        for (let i = 0; i < count; i++) {
            const inst = this.$store.state.printer[`ace_instance_${i}`]
            if (inst) list.push({ ...inst, instance: inst.instance ?? i, slots: inst.slots ?? [] })
        }
        return list
    }

    get library(): AceFilament[] {
        return this.$store.state.gui.ace?.filaments ?? []
    }

    get aceProOn(): boolean {
        const pin = this.$store.state.printer['output_pin ACE_Pro']
        return pin ? pin.value >= 0.5 : !!this.manager.ace_pro_enabled
    }

    get endlessOn(): boolean {
        return !!this.manager.endless_spool_enabled
    }

    get canUnload(): boolean {
        return (
            this.aceProOn &&
            this.manager.current_index >= 0 &&
            !this.printerIsPrinting &&
            !this.manager.toolchange_in_progress
        )
    }

    hasRfidJobs(inst: AceInstanceState): boolean {
        return Number(inst.firmware_features?.fa_rfid_scan_jobs) === 1
    }

    canScanRfid(inst: AceInstanceState): boolean {
        const job = inst.rfid_job
        return (
            this.aceProOn &&
            inst.connection_state === 'connected' &&
            inst.status === 'ready' &&
            !this.printerIsPrinting &&
            this.$store.state.printer.print_stats?.state !== 'paused' &&
            !this.manager.toolchange_in_progress &&
            (this.manager.target_index ?? -1) < 0 &&
            this.manager.current_index === -1 &&
            this.manager.toolhead_sensor === false &&
            this.manager.rdm_sensor === false &&
            (inst.feed_assist_slot ?? -1) < 0 &&
            !job?.pending_mask &&
            !job?.active_slot_plus1
        )
    }

    scanRfid(inst: AceInstanceState, slot?: number): void {
        if (!this.canScanRfid(inst)) return
        const selection = slot === undefined ? 'ALL=1' : `SLOT=${slot}`
        this.send(`ACE_SCAN_RFID INSTANCE=${inst.instance} ${selection}`, `ace_rfid_scan_${inst.instance}`)
    }

    rfidJobSummary(inst: AceInstanceState): string {
        const job = inst.rfid_job
        if (!job) return ''
        if (job.monitor_error) return job.monitor_error
        if (job.active_slot_plus1) return `Scanning slot ${job.active_slot_plus1}`
        if (job.pending_mask) return 'RFID scan queued'
        if (!job.scan_id) return ''
        const labels = [
            [job.done_mask, 'finished'],
            [job.no_tag_mask, 'no tag'],
            [job.partial_mask, 'partial'],
            [job.failed_mask, 'failed'],
            [job.blocked_mask, 'blocked'],
            [job.skipped_empty_mask, 'empty'],
            [job.skipped_loaded_mask, 'loaded'],
        ] as const
        return labels
            .filter(([mask]) => mask)
            .map(([mask, label]) => {
                const slots = [0, 1, 2, 3].filter((i) => (mask ?? 0) & (1 << i)).map((i) => i + 1)
                return `${label}: ${slots.join(',')}`
            })
            .join(' ? ')
    }

    canLoad(slot: AceSlot): boolean {
        return (
            this.aceProOn &&
            slot.status === 'ready' &&
            slot.tool !== this.manager.current_index &&
            !this.printerIsPrinting &&
            !this.manager.toolchange_in_progress
        )
    }

    hex(slot: AceSlot): string {
        return aceRgbToHex(slot.color)
    }

    slotMaterial(slot: AceSlot): string {
        if (slot.status === 'empty') return 'Empty'
        return slot.custom_name || slot.material || 'Unknown'
    }

    dryer(inst: AceInstanceState): AceDryerStatus {
        return inst.dryer_status ?? inst.dryer ?? { status: 'stop', target_temp: 0, duration: 0, remain_time: 0 }
    }

    // ACE firmware reports e.g. PTC_err / NTC_err when the heater or its sensor fails.
    dryerError(inst: AceInstanceState): boolean {
        const status = (this.dryer(inst).status ?? '').toLowerCase()
        return !!status && !['stop', 'drying'].includes(status)
    }

    remaining(inst: AceInstanceState): string {
        return aceFormatDuration(aceDryerRemainSeconds(this.dryer(inst)))
    }

    maxDryTemp(inst: AceInstanceState): number {
        return Number(inst.max_dryer_temperature) || 60
    }

    customDryValid(inst: AceInstanceState): boolean {
        return (
            this.customTemp >= 20 &&
            this.customTemp <= this.maxDryTemp(inst) &&
            this.customDuration > 0 &&
            this.customDuration <= 1440
        )
    }

    rfidProfile(slot: AceSlot): AceFilament | null {
        return slot.rfid ? aceFindBySku(this.library, slot.sku) : null
    }

    rfidNeedsApply(slot: AceSlot): boolean {
        const profile = this.rfidProfile(slot)
        return !!profile && aceSlotDiffersFrom(slot, profile)
    }

    profileLabel(f: AceFilament | null): string {
        return f ? aceFilamentLabel(f) || f.material : ''
    }

    load(slot: AceSlot): void {
        this.send(`T${slot.tool}`, `ace_load_${slot.tool}`)
    }

    unload(): void {
        this.send('ACE_CHANGE_TOOL TOOL=-1', 'ace_unload')
    }

    editSlot(slot: AceSlot): void {
        this.slotDialogSlot = slot
        this.slotDialog = true
    }

    openLibrary(prefill: Partial<AceFilament> | null = null): void {
        this.libraryPrefill = prefill
        this.libraryDialog = true
    }

    addTagToLibrary(slot: AceSlot): void {
        const known = slot.material && slot.material !== 'Unknown'
        this.openLibrary({
            brand: slot.brand ?? '',
            material: known ? slot.material : 'PLA',
            name: known ? slot.material : '',
            color: aceRgbToHex(slot.color),
            rfidSkus: slot.sku ? [slot.sku] : [],
        })
    }

    applyProfile(slot: AceSlot, profile: AceFilament | null): void {
        if (!profile) return
        this.send(aceSetSlotCommand(slot.tool, profile), `ace_slot_${slot.tool}`)
    }

    setPin(pin: string, on: boolean): void {
        this.send(`SET_PIN PIN=${pin} VALUE=${on ? 1 : 0}`, `ace_pin_${pin}`)
    }

    setEndless(on: boolean): void {
        // The SV08 config mirrors output_pin endless_spool into the driver; fall back to the driver commands.
        if ('output_pin endless_spool' in this.$store.state.printer) this.setPin('endless_spool', on)
        else this.send(on ? 'ACE_ENABLE_ENDLESS_SPOOL' : 'ACE_DISABLE_ENDLESS_SPOOL', 'ace_endless')
    }

    setRfidSync(instance: number, on: boolean): void {
        this.send(`${on ? 'ACE_ENABLE_RFID_SYNC' : 'ACE_DISABLE_RFID_SYNC'} INSTANCE=${instance}`, 'ace_rfid')
    }

    startDrying(inst: AceInstanceState, temp: number, duration: number): void {
        const t = Math.round(temp)
        const d = Math.round(duration)
        this.send(`ACE_START_DRYING INSTANCE=${inst.instance} TEMP=${t} DURATION=${d}`, `ace_dry_${inst.instance}`)
    }

    send(command: string, loading: string): void {
        this.$store.dispatch('server/addEvent', { message: command, type: 'command' })
        this.$socket.emit('printer.gcode.script', { script: command }, { loading })
    }
}
</script>

<style scoped>
.ace-unit + .ace-unit {
    margin-top: 16px;
    padding-top: 12px;
    border-top: 1px solid rgba(128, 128, 128, 0.25);
}
.ace-unit-head,
.ace-phase {
    display: flex;
    align-items: center;
    margin-bottom: 8px;
}
.ace-slots {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
}
@media (max-width: 600px) {
    .ace-slots {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
.ace-slot {
    border: 1px solid rgba(128, 128, 128, 0.3);
    border-radius: 6px;
    padding: 8px;
    min-width: 0;
}
.ace-slot--loaded {
    border-color: var(--v-primary-base);
    box-shadow: inset 0 0 0 1px var(--v-primary-base);
}
.ace-slot--empty {
    opacity: 0.6;
}
.ace-slot-top {
    display: flex;
    align-items: center;
    gap: 6px;
}
.ace-swatch {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 1px solid rgba(128, 128, 128, 0.6);
    flex: none;
}
.ace-slot-material,
.ace-ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.ace-slot-material {
    margin-top: 4px;
}
.ace-slot-actions {
    display: flex;
    margin: 4px -6px -4px;
}
.ace-dryer {
    margin-top: 12px;
}
.ace-dry-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}
.ace-dry-field {
    max-width: 110px;
}
</style>
