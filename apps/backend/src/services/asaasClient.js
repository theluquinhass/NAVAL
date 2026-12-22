// Minimal Asaas REST v3 client (https://docs.asaas.com). Card data never
// passes through NAVAL: the owner pays on the Asaas invoice page.
const REQUEST_TIMEOUT_MS = 15_000

export function createAsaasClient({ apiKey, baseUrl }, fetchImpl = fetch) {
    async function request(method, path, body) {
        let response
        try {
            response = await fetchImpl(`${baseUrl}${path}`, {
                method,
                headers: { access_token: apiKey, 'Content-Type': 'application/json', 'User-Agent': 'NAVAL' },
                body: body ? JSON.stringify(body) : undefined,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
            })
        } catch (cause) {
            throw new Error('ASAAS_UNAVAILABLE', { cause })
        }
        const data = await response.json().catch(() => null)
        if (!response.ok) {
            const description = data?.errors?.[0]?.description ?? ''
            throw new Error('ASAAS_REQUEST_FAILED', { cause: { status: response.status, message: description } })
        }
        return data
    }

    return {
        createCustomer: (customer) => request('POST', '/customers', customer),
        // Asaas updates customers with PUT; only the fields sent change.
        updateCustomer: (id, customer) => request('PUT', `/customers/${encodeURIComponent(id)}`, customer),
        getCustomer: (id) => request('GET', `/customers/${encodeURIComponent(id)}`),
        createSubscription: (subscription) => request('POST', '/subscriptions', subscription),
        deleteSubscription: (id) => request('DELETE', `/subscriptions/${encodeURIComponent(id)}`),
        getSubscription: (id) => request('GET', `/subscriptions/${encodeURIComponent(id)}`),
        // Subscriptions tagged with the barbershop id (externalReference).
        listSubscriptions: ({ externalReference }) => request('GET', `/subscriptions?${new URLSearchParams({ externalReference, limit: '100' })}`),
        // nextDueDate here only moves charges not generated yet; existing ones
        // keep their due date (https://docs.asaas.com/reference/atualizar-assinatura-existente).
        // updatePendingPayments: true also updates charges generated and not paid yet.
        updateSubscription: (id, subscription) => request('PUT', `/subscriptions/${encodeURIComponent(id)}`, subscription),
        // GET /payments filtered by subscription (and status): not limited to the
        // 10-item default page of /subscriptions/{id}/payments.
        listPayments: ({ subscription, status }) => request('GET', `/payments?${new URLSearchParams({
            subscription,
            ...(status ? { status } : {}),
            limit: '100'
        })}`),
        // billingType, value and dueDate are required (atualizar-cobranca-existente).
        updatePayment: (id, payment) => request('PUT', `/payments/${encodeURIComponent(id)}`, payment),
        // Removes an unpaid charge (pending or overdue); the subscription stays.
        deletePayment: (id) => request('DELETE', `/payments/${encodeURIComponent(id)}`),
        // Hosted checkout: the owner types the card on Asaas, never on NAVAL.
        createCheckout: (checkout) => request('POST', '/checkouts', checkout),
        cancelCheckout: (id) => request('POST', `/checkouts/${encodeURIComponent(id)}/cancel`),
        // Every charge of a customer (all subscriptions), newest first. One
        // barbershop has few charges; 100 covers years of monthly payments.
        listCustomerPayments: (customerId) => request('GET', `/payments?customer=${encodeURIComponent(customerId)}&limit=100`),
        // Full refund of a card or Pix charge (no value = the whole amount).
        // Answers with the charge: it stays RECEIVED until the refund (in
        // refunds[]) is DONE, which may wait for approval in the Asaas panel.
        refundPayment: (id) => request('POST', `/payments/${encodeURIComponent(id)}/refund`, { description: 'Arrependimento em até 7 dias (CDC, art. 49)' }),
        listRefunds: (id) => request('GET', `/payments/${encodeURIComponent(id)}/refunds`)
    }
}
