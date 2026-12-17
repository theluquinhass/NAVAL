import api from './api.js'

const PATH = '/profile/booking-page'

export async function getBookingPage() {
    return (await api.get(PATH)).data.page
}

export async function saveBookingPage({ accent, welcomeMessage }) {
    return (await api.put(PATH, { accent, welcomeMessage })).data.page
}

export async function uploadBookingImage(kind, jpeg) {
    return (await api.put(`${PATH}/images/${kind}`, jpeg, { headers: { 'Content-Type': 'image/jpeg' } })).data.page
}

export async function removeBookingImage(kind) {
    return (await api.delete(`${PATH}/images/${kind}`)).data.page
}
