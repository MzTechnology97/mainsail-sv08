// Status objects exposed by the acepro-any-klipper driver (Anycubic ACE Pro).
// `printer.ace` is the manager, `printer.ace_instance_<n>` one ACE unit.

export interface AceDryerStatus {
    status: 'stop' | 'drying' | 'error' | string
    target_temp: number
    duration: number // minutes
    remain_time: number // seconds on most firmware, minutes on some ACE1 builds
}

export interface AceSlot {
    index: number
    tool: number
    status: string // ready, empty, feeding, unwinding, preload, identifying, ...
    color: number[] // [R, G, B]
    material: string
    temp: number
    rfid: boolean
    park_state?: string
    custom_name?: string
    sku?: string
    brand?: string
    extruder_temp?: { min: number; max: number }
    hotbed_temp?: { min: number; max: number }
    total?: number
    current?: number
}

export interface AceInstanceState {
    instance: number
    status: string
    connection_state?: string
    firmware?: string
    model?: string
    temp?: number
    humidity?: number
    dryer_status?: AceDryerStatus
    dryer?: AceDryerStatus // key used before the first device reply
    rfid_sync_enabled?: boolean
    feed_assist_slot?: number
    max_dryer_temperature?: number
    slots: AceSlot[]
}

export interface AceManagerState {
    ace_instances: number
    current_index: number
    target_index?: number
    endless_spool_enabled: boolean
    endless_spool_match_mode: 'exact' | 'material' | 'next' | string
    ace_pro_enabled: boolean
    toolhead_sensor: boolean | null
    rdm_sensor: boolean | null
    toolchange_in_progress?: boolean
    toolchange_phase?: string
    stats?: { tool_changes: number; purge_mm: number; cuts: number }
}

/** A filament profile in the ACE library (Moonraker database, namespace mainsail, key ace.filaments). */
export interface AceFilament {
    id: string
    brand: string
    name: string
    material: string
    color: string // #RRGGBB
    temp: number // nozzle °C sent to ACE_SET_SLOT
    preset: string // slicer filament preset name (FILAMENT_SETTINGS_ID), optional
    rfidSkus: string[] // RFID SKUs (e.g. Bambu Lab "A01-K1") that resolve to this profile
}

export interface AceDryPreset {
    material: string
    temp: number
    duration: number // minutes
}
