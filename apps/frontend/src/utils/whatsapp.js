/** wa.me link that opens a chat with `number` (country code + DDD + number) and a prefilled message. */
export function whatsappUrl(number, message) {
    return `https://wa.me/${number}?text=${encodeURIComponent(message)}`
}
