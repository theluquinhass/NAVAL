// Minimal JPEG reader: checks the size and drops metadata without decoding the
// pixels. Phones write the GPS position in EXIF (APP1); the panel re-encodes
// the photo, but the API must not trust that.
const SOI = 0xd8
const EOI = 0xd9
const START_OF_SCAN = 0xda
const COMMENT = 0xfe
const FIRST_APP = 0xe0
const LAST_APP = 0xef
const JFIF = { marker: 0xe0, signature: Buffer.from('JFIF\0') }
const ICC_PROFILE = { marker: 0xe2, signature: Buffer.from('ICC_PROFILE\0') }
const ADOBE = { marker: 0xee, signature: Buffer.from('Adobe') }
// Needed to show the colours right. Everything else in APPn is metadata,
// including the thumbnails (JFXX) and extra photos (MPF) that reuse APP0/APP2.
const KEPT_APPS = [JFIF, ICC_PROFILE, ADOBE]
// Frame headers (SOF0-SOF15) except DHT (C4), JPG (C8) and DAC (CC).
const isFrameHeader = (marker) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)

function isMetadata(marker, payload) {
    if (marker === COMMENT) return true
    if (marker < FIRST_APP || marker > LAST_APP) return false
    return !KEPT_APPS.some((app) => app.marker === marker && payload.subarray(0, app.signature.length).equals(app.signature))
}

// End of the compressed data of a scan: the next 0xFF that starts a marker
// (FF00 is an escaped byte and FFD0-FFD7 are restarts, both part of the data).
function scanEnd(buffer, start) {
    for (let at = buffer.indexOf(0xff, start); at !== -1 && at + 1 < buffer.length; at = buffer.indexOf(0xff, at + 1)) {
        const next = buffer[at + 1]
        if (next !== 0x00 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) return at
    }
    return -1
}

/**
 * @param {Buffer} buffer
 * @param {{ width: number, height: number }} expected
 * @returns {Buffer | null} the JPEG without metadata and without anything
 *   after its end, or null when it is not a JPEG of exactly the expected size
 */
export function cleanJpeg(buffer, expected) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== SOI) return null

    const kept = [buffer.subarray(0, 2)]
    let sizeMatches = false
    let hasScan = false
    let offset = 2
    while (offset + 2 <= buffer.length) {
        if (buffer[offset] !== 0xff) return null
        const marker = buffer[offset + 1]
        if (marker === 0xff) { offset += 1; continue }
        if (marker === EOI) return hasScan ? Buffer.concat([...kept, buffer.subarray(offset, offset + 2)]) : null
        if (offset + 4 > buffer.length) return null

        const end = offset + 2 + buffer.readUInt16BE(offset + 2)
        if (end < offset + 4 || end > buffer.length) return null

        if (isFrameHeader(marker)) {
            if (end < offset + 9) return null
            if (buffer.readUInt16BE(offset + 5) !== expected.height || buffer.readUInt16BE(offset + 7) !== expected.width) return null
            sizeMatches = true
        }
        if (marker === START_OF_SCAN) {
            const dataEnd = sizeMatches ? scanEnd(buffer, end) : -1
            if (dataEnd === -1) return null
            kept.push(buffer.subarray(offset, dataEnd))
            hasScan = true
            offset = dataEnd
            continue
        }
        if (!isMetadata(marker, buffer.subarray(offset + 4, end))) kept.push(buffer.subarray(offset, end))
        offset = end
    }
    return null
}
