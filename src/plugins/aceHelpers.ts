import { AceDryerStatus, AceDryPreset, AceFilament, AceSlot } from '@/types/ace'

// Same presets as the driver's Fluidd panel; the SV08 config defines matching ACE_DRY macros.
export const ACE_DRY_PRESETS: AceDryPreset[] = [
    { material: 'PLA', temp: 45, duration: 240 },
    { material: 'PETG', temp: 55, duration: 360 },
    { material: 'ABS', temp: 65, duration: 360 },
    { material: 'ASA', temp: 65, duration: 360 },
    { material: 'TPU', temp: 50, duration: 360 },
    { material: 'PA', temp: 65, duration: 480 },
]

export const ACE_MATERIALS = ['PLA', 'PLA+', 'PLA Matte', 'PLA Silk', 'PETG', 'ABS', 'ASA', 'TPU', 'PA', 'PC', 'PVA', 'HIPS']

// Nozzle temperatures proposed for a new profile (the user can change them).
const MATERIAL_TEMPS: Record<string, number> = {
    PLA: 210,
    'PLA+': 215,
    'PLA MATTE': 210,
    'PLA SILK': 215,
    PETG: 240,
    ABS: 250,
    ASA: 255,
    TPU: 220,
    PA: 260,
    PC: 270,
    PVA: 190,
    HIPS: 235,
}

export function aceDefaultTemp(material: string): number {
    return MATERIAL_TEMPS[(material ?? '').trim().toUpperCase()] ?? 210
}

export function aceRgbToHex(color: number[] | undefined): string {
    if (!Array.isArray(color) || color.length < 3) return '#000000'
    return (
        '#' +
        color
            .slice(0, 3)
            .map((c) =>
                Math.max(0, Math.min(255, Math.round(Number(c) || 0)))
                    .toString(16)
                    .padStart(2, '0')
            )
            .join('')
            .toUpperCase()
    )
}

/** "#RRGGBB" -> "R,G,B" as ACE_SET_SLOT COLOR expects. */
export function aceHexToRgbParam(hex: string): string {
    const m = /^#?([0-9a-f]{6})$/i.exec((hex ?? '').trim())
    if (!m) return '0,0,0'
    const v = parseInt(m[1], 16)
    return `${(v >> 16) & 255},${(v >> 8) & 255},${v & 255}`
}

/** G-code parameter values cannot hold spaces or quotes: keep them readable with underscores. */
export function aceParamValue(value: string): string {
    return (value ?? '')
        .trim()
        .replace(/["'=\s]+/g, '_')
        .replace(/_+/g, '_')
}

export function aceSetSlotCommand(
    tool: number,
    entry: { material: string; color: string; temp: number; preset?: string }
): string {
    const temp = Math.round(Number(entry.temp))
    if (!Number.isFinite(temp) || temp < 1 || temp > 300) throw new Error('Temperature must be 1-300 °C')
    const material = aceParamValue(entry.material)
    if (!material) throw new Error('Material is required')
    let cmd = `ACE_SET_SLOT T=${tool} MATERIAL="${material}" COLOR="${aceHexToRgbParam(entry.color)}" TEMP=${temp}`
    const preset = (entry.preset ?? '').trim().replace(/"/g, '')
    if (preset) cmd += ` FILAMENT_SETTINGS_ID="${preset}"`
    return cmd
}

/** Remaining drying time in seconds. ACE1 firmware reports seconds or minutes; same guess as the Fluidd panel. */
export function aceDryerRemainSeconds(dryer: AceDryerStatus | undefined): number {
    if (!dryer || dryer.status !== 'drying') return 0
    const remain = Number(dryer.remain_time) || 0
    const duration = Number(dryer.duration) || 0
    return remain > duration + 1 ? remain : remain * 60
}

export function aceFormatDuration(seconds: number): string {
    const s = Math.max(0, Math.round(seconds))
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}

export function aceDryPresetFor(material: string): AceDryPreset | null {
    const key = (material ?? '').trim().toUpperCase()
    if (!key) return null
    return (
        ACE_DRY_PRESETS.find((p) => p.material === key) ??
        ACE_DRY_PRESETS.find((p) => key.startsWith(p.material)) ??
        null
    )
}

export function aceNormalizeSku(sku: string | undefined): string {
    return (sku ?? '').trim().toUpperCase()
}

/** Library profile that claims the RFID SKU of a slot. */
export function aceFindBySku(library: AceFilament[], sku: string | undefined): AceFilament | null {
    const key = aceNormalizeSku(sku)
    if (!key) return null
    return library.find((f) => (f.rfidSkus ?? []).some((s) => aceNormalizeSku(s) === key)) ?? null
}

/** True when the slot does not already hold what the profile would set. */
export function aceSlotDiffersFrom(slot: AceSlot, profile: AceFilament): boolean {
    return (
        aceParamValue(slot.material) !== aceParamValue(profile.material) ||
        Number(slot.temp) !== Number(profile.temp) ||
        aceRgbToHex(slot.color) !== (profile.color ?? '').toUpperCase() ||
        (slot.custom_name ?? '') !== (profile.preset ?? '')
    )
}

export function aceFilamentLabel(f: Pick<AceFilament, 'brand' | 'name' | 'material'>): string {
    return [f.brand, f.name || f.material].filter((s) => (s ?? '').trim()).join(' ')
}

export function aceNewFilamentId(library: AceFilament[]): string {
    let n = library.length + 1
    const ids = new Set(library.map((f) => f.id))
    while (ids.has(`f${n}`)) n++
    return `f${n}`
}

/** Slot statuses that mean the ACE is moving filament in that slot. */
export function aceSlotBusy(status: string): boolean {
    return ['feeding', 'unwinding', 'shifting', 'preload', 'identifying'].includes(status)
}
