import { render, screen } from '@testing-library/react'
import Metric from './FinanceMetric.jsx'

function metricFor(value) {
    render(<Metric label="Saldo" value={value} tone="balance" />)
    return screen.getByText('Saldo').closest('article')
}

describe('Metric de saldo', () => {
    test('saldo negativo aparece como perda', () => {
        const metric = metricFor('-332.00')
        expect(metric.classList.contains('finance-metric--danger')).toBe(true)
        expect(metric.classList.contains('finance-metric--success')).toBe(false)
    })

    test('saldo positivo aparece como ganho', () => {
        expect(metricFor(150.5).classList.contains('finance-metric--success')).toBe(true)
    })

    test('saldo zerado fica neutro', () => {
        const metric = metricFor('0.00')
        expect(metric.classList.contains('finance-metric--success')).toBe(false)
        expect(metric.classList.contains('finance-metric--danger')).toBe(false)
    })

    test('outros tons continuam fixos', () => {
        render(<Metric label="Estornos" value="10.00" tone="danger" />)
        expect(screen.getByText('Estornos').closest('article').classList.contains('finance-metric--danger')).toBe(true)
    })
})
