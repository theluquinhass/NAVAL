// One admin billing change at a time per barbershop (status override or free
// days): both can make Asaas changes that cannot be undone, so a double click
// or two admin tabs must never run them side by side. Single API process.
const inProgress = new Set()

/** Runs `work` holding the barbershop's lock, or throws ADMIN_BILLING_IN_PROGRESS. */
export async function withBarbershopLock(barbershopId, work) {
    if (inProgress.has(barbershopId)) throw new Error('ADMIN_BILLING_IN_PROGRESS')
    inProgress.add(barbershopId)
    try {
        return await work()
    } finally {
        inProgress.delete(barbershopId)
    }
}
