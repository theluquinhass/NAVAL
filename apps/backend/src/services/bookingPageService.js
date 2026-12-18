import { createPublicClient, createUserClient } from '../config/supabase.js'
import { BOOKING_IMAGES } from '../validation/bookingPageValidation.js'
import { getBarbershopIdForUser } from './barbershopService.js'
import { bookingImageCache } from './bookingImageCache.js'
import { cleanJpeg } from './jpeg.js'

const SETTINGS_TABLE = 'booking_page_settings'
const IMAGES_TABLE = 'booking_page_images'

/**
 * Public path of a photo in this API. The version changes with every upload,
 * so browsers and WhatsApp never keep the previous photo under the new URL.
 */
export function bookingImagePath(slug, kind, version) {
    return version ? `/booking/${encodeURIComponent(slug)}/images/${kind}?v=${version}` : null
}

const versionOf = (updatedAt) => (updatedAt ? Date.parse(updatedAt) : null)

/** Shape read by the public page: never fails, the page works without it. */
export async function getPublicBookingPage(slug) {
    const { data, error } = await createPublicClient().rpc('get_public_booking_page', { p_slug: slug })
    if (error) {
        console.error('[booking-page] public read failed', error.code ?? '', error.message ?? '')
        return null
    }
    const row = data?.[0]
    if (!row) return null
    return {
        accent: row.accent ?? null,
        welcomeMessage: row.welcome_message ?? null,
        coverPath: bookingImagePath(slug, 'cover', row.cover_version),
        logoPath: bookingImagePath(slug, 'logo', row.logo_version)
    }
}

// The version comes from the visitor, so it is not part of the cache key: one
// entry per photo, and invented versions cannot push other photos out.
// A version different from the cached one reads the database again.
const normalizeVersion = (version) => (/^\d{1,16}$/.test(version) ? version : '')

/** @returns {Promise<Buffer | null>} */
export async function getPublicBookingImage(slug, kind, version) {
    const key = `${slug}/${kind}`
    const wanted = normalizeVersion(version)
    const cached = bookingImageCache.get(key)
    if (cached && cached.version === wanted) return cached.jpeg

    const { data, error } = await createPublicClient().rpc('get_public_booking_image', { p_slug: slug, p_kind: kind })
    if (error) throw new Error('BOOKING_IMAGE_READ_FAILED', { cause: error })
    // Checked again on the way out: an owner can write to the table directly
    // with their own token, skipping the check done on upload.
    const jpeg = data ? cleanJpeg(Buffer.from(data, 'base64'), BOOKING_IMAGES[kind]) : null
    if (jpeg) bookingImageCache.set(key, { jpeg, version: wanted })
    return jpeg
}

export async function getBookingPage(token, userId) {
    const profileId = await getBarbershopIdForUser(token, userId)
    const supabase = createUserClient(token)
    const [shop, settings, images] = await Promise.all([
        supabase.from('barbershops').select('slug').eq('id', profileId).single(),
        supabase.from(SETTINGS_TABLE).select('accent, welcome_message').eq('profile_id', profileId).maybeSingle(),
        supabase.from(IMAGES_TABLE).select('kind, updated_at').eq('profile_id', profileId)
    ])
    const error = shop.error || settings.error || images.error
    if (error) throw new Error('BOOKING_PAGE_READ_FAILED', { cause: error })

    const pathOf = (kind) => bookingImagePath(
        shop.data.slug, kind, versionOf(images.data.find((image) => image.kind === kind)?.updated_at)
    )
    return {
        accent: settings.data?.accent ?? null,
        welcomeMessage: settings.data?.welcome_message ?? null,
        coverPath: pathOf('cover'),
        logoPath: pathOf('logo')
    }
}

export async function saveBookingPage(token, userId, page) {
    const profileId = await getBarbershopIdForUser(token, userId)
    const { error } = await createUserClient(token)
        .from(SETTINGS_TABLE)
        .upsert({ profile_id: profileId, accent: page.accent, welcome_message: page.welcomeMessage }, { onConflict: 'profile_id' })
    if (error) throw new Error('BOOKING_PAGE_SAVE_FAILED', { cause: error })
    return getBookingPage(token, userId)
}

/** @param {Buffer} jpeg already checked by cleanJpeg */
export async function saveBookingImage(token, userId, kind, jpeg) {
    const profileId = await getBarbershopIdForUser(token, userId)
    const { error } = await createUserClient(token)
        .from(IMAGES_TABLE)
        // PostgREST reads bytea in the Postgres hex format.
        .upsert({ profile_id: profileId, kind, image: `\\x${jpeg.toString('hex')}` }, { onConflict: 'profile_id,kind' })
    if (error) throw new Error('BOOKING_PAGE_SAVE_FAILED', { cause: error })
    // The Privacy Policy promises that a replaced photo is gone at once.
    bookingImageCache.clear()
    return getBookingPage(token, userId)
}

export async function deleteBookingImage(token, userId, kind) {
    const profileId = await getBarbershopIdForUser(token, userId)
    const { error } = await createUserClient(token).from(IMAGES_TABLE).delete().eq('profile_id', profileId).eq('kind', kind)
    if (error) throw new Error('BOOKING_PAGE_SAVE_FAILED', { cause: error })
    bookingImageCache.clear()
    return getBookingPage(token, userId)
}
