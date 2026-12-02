import { useEffect, useRef, useState } from 'react'
import Icon from '../../../components/ui/Icon.jsx'
import { DEMO_DAYS, DEMO_SERVICES, DEMO_SHOP_NAME, DEMO_SLOTS, DEMO_TAKEN_SLOTS } from '../content.js'
import './bookingDemo.css'

function ChipRadio({ name, value, checked, disabled, onChange, children, className }) {
    return (
        <label className={`booking-demo__option ${className}`}>
            <input
                className="booking-demo__radio"
                type="radio"
                name={name}
                value={value}
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(value)}
            />
            <span className="booking-demo__face">{children}</span>
        </label>
    )
}

function Confirmation({ service, day, slot, resultRef, onReset }) {
    return (
        <div className="booking-demo__result">
            <Icon name="check" className="booking-demo__result-icon" />
            <h3 ref={resultRef} tabIndex={-1}>Horário reservado!</h3>
            <dl className="booking-demo__summary">
                <div><dt>Serviço</dt><dd>{service.name}</dd></div>
                <div><dt>Quando</dt><dd>{day.long}, {slot}</dd></div>
                <div><dt>Valor</dt><dd>{service.price}</dd></div>
            </dl>
            <p className="booking-demo__note">Na sua barbearia, essa reserva cai direto na agenda do painel.</p>
            <button className="booking-demo__submit booking-demo__submit--ghost" type="button" onClick={onReset}>
                Fazer outra reserva
            </button>
        </div>
    )
}

export default function BookingDemo() {
    const [serviceId, setServiceId] = useState(DEMO_SERVICES[0].id)
    const [dayId, setDayId] = useState(DEMO_DAYS[0].id)
    const [slot, setSlot] = useState(null)
    const [isConfirmed, setIsConfirmed] = useState(false)
    const hasInteracted = useRef(false)
    const resultRef = useRef(null)
    const formRef = useRef(null)

    const service = DEMO_SERVICES.find((item) => item.id === serviceId)
    const day = DEMO_DAYS.find((item) => item.id === dayId)
    const takenSlots = DEMO_TAKEN_SLOTS[dayId] ?? []

    // Keep keyboard focus inside the demo when the form and the confirmation swap places.
    useEffect(() => {
        if (!hasInteracted.current) return
        if (isConfirmed) resultRef.current?.focus()
        else formRef.current?.querySelector('input:checked')?.focus()
    }, [isConfirmed])

    function chooseDay(id) {
        setDayId(id)
        setSlot(null)
    }

    function confirm(event) {
        event.preventDefault()
        if (!slot) return
        hasInteracted.current = true
        setIsConfirmed(true)
    }

    function reset() {
        setSlot(null)
        setIsConfirmed(false)
    }

    return (
        <div id="demonstracao" className="booking-demo">
            <p className="booking-demo__hint"><Icon name="sparkle" />Experimente: é assim que seu cliente agenda</p>
            <div className="booking-demo__phone">
                <div className="booking-demo__head">
                    <p className="booking-demo__eyebrow">Agendamento online</p>
                    <p className="booking-demo__shop">{DEMO_SHOP_NAME}</p>
                </div>

                {isConfirmed ? (
                    <Confirmation service={service} day={day} slot={slot} resultRef={resultRef} onReset={reset} />
                ) : (
                    <form ref={formRef} className="booking-demo__form" onSubmit={confirm} aria-label="Demonstração de agendamento">
                        <fieldset>
                            <legend>Serviço</legend>
                            <div className="booking-demo__services">
                                {DEMO_SERVICES.map((item) => (
                                    <ChipRadio key={item.id} name="demo-service" value={item.id} checked={item.id === serviceId} onChange={setServiceId} className="booking-demo__option--service">
                                        <span className="booking-demo__service-name">{item.name}<small>{item.duration}</small></span>
                                        <span className="booking-demo__price">{item.price}</span>
                                    </ChipRadio>
                                ))}
                            </div>
                        </fieldset>

                        <fieldset>
                            <legend>Dia</legend>
                            <div className="booking-demo__days">
                                {DEMO_DAYS.map((item) => (
                                    <ChipRadio key={item.id} name="demo-day" value={item.id} checked={item.id === dayId} onChange={chooseDay} className="booking-demo__option--chip">
                                        <span aria-hidden="true">{item.short}</span>
                                        <span className="landing-sr-only">{item.long}</span>
                                    </ChipRadio>
                                ))}
                            </div>
                        </fieldset>

                        <fieldset>
                            <legend>Horários de {day.long.toLowerCase()}</legend>
                            <div className="booking-demo__slots">
                                {DEMO_SLOTS.map((time) => {
                                    const isTaken = takenSlots.includes(time)
                                    return (
                                        <ChipRadio key={time} name="demo-slot" value={time} checked={time === slot} disabled={isTaken} onChange={setSlot} className="booking-demo__option--chip">
                                            {time}
                                            {isTaken && <span className="landing-sr-only"> (ocupado)</span>}
                                        </ChipRadio>
                                    )
                                })}
                            </div>
                        </fieldset>

                        <button className="booking-demo__submit" type="submit" disabled={!slot}>
                            {slot ? `Confirmar ${slot} · ${service.price}` : 'Escolha um horário'}
                        </button>
                    </form>
                )}
            </div>

            <div className="booking-demo__toast" role="status" aria-live="polite">
                {isConfirmed && (
                    <>
                        <Icon name="check" />
                        <span><strong>Novo agendamento</strong><small>{day.long}, {slot} · {service.name}</small></span>
                    </>
                )}
            </div>
        </div>
    )
}
