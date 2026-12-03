import { useLayoutEffect, useRef } from 'react'
import { renderReminderMessage } from './returnReminder.js'
import { CUSTOM_TEMPLATE_ID, REMINDER_FIELDS, ensureLink, insertField } from './reminderTemplates.js'

const MAX_TEMPLATE_LENGTH = 600

// Lets the owner pick a ready-made message (shown already filled in) or write
// their own, inserting the per-customer fields with buttons instead of typing {nome}.
export default function ReminderTemplatePicker({ presets, selectedId, customText, sample, optOutNotice, onSelect, onCustomChange }) {
    const textareaRef = useRef(null)
    const pendingCaret = useRef(null)

    useLayoutEffect(() => {
        const textarea = textareaRef.current
        if (pendingCaret.current === null || !textarea) return
        textarea.focus()
        textarea.setSelectionRange(pendingCaret.current, pendingCaret.current)
        pendingCaret.current = null
    }, [customText])

    function handleInsert(key) {
        const textarea = textareaRef.current
        const start = textarea?.selectionStart ?? customText.length
        const end = textarea?.selectionEnd ?? customText.length
        const next = insertField(customText, start, end, key)
        if (next.text.length > MAX_TEMPLATE_LENGTH) return
        pendingCaret.current = next.cursor
        onCustomChange(next.text)
    }

    const isCustom = selectedId === CUSTOM_TEMPLATE_ID

    return (
        <fieldset className="template-picker">
            <legend>Mensagem que o cliente recebe</legend>
            <p className="template-picker__hint">O nome do cliente, os dias e o link de agendamento são preenchidos sozinhos.</p>
            <p className="template-picker__hint template-picker__opt-out">
                Toda mensagem termina com esta frase, que não pode ser mudada: “{optOutNotice}”
            </p>
            {presets.map((preset) => (
                <label key={preset.id} className="template-option">
                    <input
                        type="radio"
                        name="reminder-template"
                        value={preset.id}
                        checked={selectedId === preset.id}
                        onChange={() => onSelect(preset.id)}
                    />
                    <span className="template-option__body">
                        <strong>{preset.label}</strong>
                        <span className="template-option__text">{renderReminderMessage(preset.template, sample)}</span>
                    </span>
                </label>
            ))}
            <label className="template-option">
                <input
                    type="radio"
                    name="reminder-template"
                    value={CUSTOM_TEMPLATE_ID}
                    checked={isCustom}
                    onChange={() => onSelect(CUSTOM_TEMPLATE_ID)}
                />
                <span className="template-option__body">
                    <strong>Escrever a minha</strong>
                    <span className="template-option__text">Comece de um modelo e mude o que quiser.</span>
                </span>
            </label>

            {isCustom && (
                <div className="template-editor">
                    <div className="reminder-dialog__field">
                        <label htmlFor="return-template">Sua mensagem</label>
                        <textarea
                            id="return-template"
                            ref={textareaRef}
                            rows={5}
                            maxLength={MAX_TEMPLATE_LENGTH}
                            value={customText}
                            onChange={(event) => onCustomChange(event.target.value)}
                            aria-describedby="return-template-hint"
                        />
                        <small id="return-template-hint">
                            Se esquecer o link de agendamento, ele entra no final. {customText.length}/{MAX_TEMPLATE_LENGTH}
                        </small>
                    </div>
                    <div className="template-editor__fields" role="group" aria-label="Inserir na mensagem">
                        <span aria-hidden="true">Inserir:</span>
                        {REMINDER_FIELDS.map((field) => (
                            <button key={field.key} type="button" className="template-editor__chip" onClick={() => handleInsert(field.key)}>
                                + {field.label}
                            </button>
                        ))}
                    </div>
                    <div className="return-settings__preview" aria-live="polite">
                        <span>Como o cliente vai ver</span>
                        <p>{renderReminderMessage(ensureLink(customText), sample)}</p>
                    </div>
                </div>
            )}
        </fieldset>
    )
}
