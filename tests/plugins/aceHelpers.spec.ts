import { describe, expect, it } from 'vitest'
import {
    aceDefaultTemp,
    aceDryerRemainSeconds,
    aceDryPresetFor,
    aceFindBySku,
    aceFormatDuration,
    aceHexToRgbParam,
    aceNewFilamentId,
    aceParamValue,
    aceRgbToHex,
    aceSetSlotCommand,
    aceSlotDiffersFrom,
} from '@/plugins/aceHelpers'
import { AceFilament, AceSlot } from '@/types/ace'

const pla: AceFilament = {
    id: 'f1',
    brand: 'Bambu Lab',
    name: 'PLA Matte',
    material: 'PLA',
    color: '#FFFFFF',
    temp: 210,
    preset: 'Bambu PLA Matte @SV08',
    rfidSkus: ['A01-K1'],
}

const slot: AceSlot = {
    index: 0,
    tool: 0,
    status: 'ready',
    color: [255, 255, 255],
    material: 'PLA',
    temp: 210,
    rfid: false,
}

describe('aceHelpers', () => {
    it('converts colors both ways', () => {
        expect(aceRgbToHex([111, 80, 52])).toBe('#6F5034')
        expect(aceRgbToHex(undefined)).toBe('#000000')
        expect(aceHexToRgbParam('#6F5034')).toBe('111,80,52')
        expect(aceHexToRgbParam('bad')).toBe('0,0,0')
    })

    it('builds ACE_SET_SLOT with quoted, space-free values', () => {
        expect(aceSetSlotCommand(2, { material: 'PLA Matte', color: '#FF0000', temp: 205, preset: 'My "PLA"' })).toBe(
            'ACE_SET_SLOT T=2 MATERIAL="PLA_Matte" COLOR="255,0,0" TEMP=205 FILAMENT_SETTINGS_ID="My PLA"'
        )
        expect(aceSetSlotCommand(0, { material: 'PETG', color: '#000000', temp: 240 })).toBe(
            'ACE_SET_SLOT T=0 MATERIAL="PETG" COLOR="0,0,0" TEMP=240'
        )
    })

    it('rejects values the driver refuses', () => {
        expect(() => aceSetSlotCommand(0, { material: 'PLA', color: '#000000', temp: 0 })).toThrow()
        expect(() => aceSetSlotCommand(0, { material: '  ', color: '#000000', temp: 210 })).toThrow()
        expect(aceParamValue(' a  b=c ')).toBe('a_b_c')
    })

    it('guesses the remaining drying time unit', () => {
        expect(aceDryerRemainSeconds({ status: 'drying', target_temp: 45, duration: 240, remain_time: 7200 })).toBe(
            7200
        )
        expect(aceDryerRemainSeconds({ status: 'drying', target_temp: 45, duration: 240, remain_time: 120 })).toBe(7200)
        expect(aceDryerRemainSeconds({ status: 'stop', target_temp: 0, duration: 0, remain_time: 0 })).toBe(0)
        expect(aceFormatDuration(7260)).toBe('2h 01m')
        expect(aceFormatDuration(300)).toBe('5m')
    })

    it('picks dry presets and default temps by material', () => {
        expect(aceDryPresetFor('PLA Matte')?.temp).toBe(45)
        expect(aceDryPresetFor('petg')?.duration).toBe(360)
        expect(aceDryPresetFor('Unknown')).toBeNull()
        expect(aceDefaultTemp('ABS')).toBe(250)
        expect(aceDefaultTemp('Foo')).toBe(210)
    })

    it('resolves RFID SKUs to library profiles', () => {
        expect(aceFindBySku([pla], ' a01-k1 ')?.id).toBe('f1')
        expect(aceFindBySku([pla], 'A00-N1')).toBeNull()
        expect(aceFindBySku([pla], undefined)).toBeNull()
    })

    it('detects when a slot already matches a profile', () => {
        expect(aceSlotDiffersFrom({ ...slot, custom_name: 'Bambu PLA Matte @SV08' }, pla)).toBe(false)
        expect(aceSlotDiffersFrom({ ...slot, temp: 975 }, pla)).toBe(true)
    })

    it('creates unique profile ids', () => {
        expect(aceNewFilamentId([pla])).toBe('f2')
        expect(aceNewFilamentId([pla, { ...pla, id: 'f2' }])).toBe('f3')
    })
})
