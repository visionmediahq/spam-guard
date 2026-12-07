import { describe, expect, it } from 'vitest'
import { ERROR_TEXT, spamErrorText, spamText } from '../src/lib/spam-text'

describe('spamText', () => {
  it('builds the v1.0 sentences from the default parts', () => {
    const sv = spamText()
    expect(`${sv.needsJs} ${sv.call}`).toBe('Formuläret kräver JavaScript. Ring oss på')
    expect(`${sv.failed} ${sv.call}`).toBe('Meddelandet skickades inte. Ring oss på')
    expect(`${sv.wait} ${sv.waitCall}`).toBe('Du har skickat flera meddelanden på kort tid. Vänta en stund, eller ring oss på')
    const en = spamText('en')
    expect(`${en.needsJs} ${en.call}`).toBe('This form needs JavaScript. Call us on')
    expect(`${en.failed} ${en.call}`).toBe('Your message was not sent. Call us on')
    expect(`${en.wait} ${en.waitCall}`).toBe('You have sent several messages in a short time. Please wait a while, or call us on')
  })

  it('replaces only the parts a site gives', () => {
    const t = spamText('en', { sent: 'Thank you! I will get back to you as soon as I can.', call: 'Please call' })
    expect(t.sent).toBe('Thank you! I will get back to you as soon as I can.')
    expect(t.call).toBe('Please call')
    expect(t.or).toBe('or e-mail')
  })
  it('falls back to Swedish for another lang, and keeps defaults for empty parts', () => {
    expect(spamText('de' as never).sent).toBe('Tack! Vi hör av oss så snart vi kan.')
    expect(spamText('sv', { sent: undefined, call: '' }).sent).toBe('Tack! Vi hör av oss så snart vi kan.')
    expect(spamText('sv', { sent: undefined, call: '' }).call).toBe('Ring oss på')
  })

  it('has the no-contact parts (1.2), overridable like the others', () => {
    const sv = spamText()
    expect(`${sv.needsJs} ${sv.turnOn}`).toBe('Formuläret kräver JavaScript. Slå på det för att skicka ett meddelande.')
    expect(`${sv.failed} ${sv.retry}`).toBe('Meddelandet skickades inte. Formuläret kräver JavaScript: slå på det och försök igen.')
    expect(`${sv.wait} ${sv.waitRetry}`).toBe('Du har skickat flera meddelanden på kort tid. Vänta en stund och försök igen.')
    expect(spamText('en', { retry: 'Please try again later.' }).retry).toBe('Please try again later.')
  })
})

describe('Norwegian bokmål and the honeypot label', () => {
  it('has nb texts for every part', () => {
    const nb = spamText('nb')
    expect(`${nb.needsJs} ${nb.call}`).toBe('Skjemaet krever JavaScript. Ring oss på')
    expect(`${nb.wait} ${nb.waitMail}`).toBe('Du har sendt flere meldinger på kort tid. Vent litt, eller send e-post til')
    expect(`${nb.needsJs} ${nb.turnOn}`).toBe('Skjemaet krever JavaScript. Slå det på for å sende en melding.')
    for (const [key, value] of Object.entries(nb)) expect(value, key).not.toBe('')
    expect(Object.keys(nb).sort()).toEqual(Object.keys(spamText('sv')).sort())
  })

  it('has the honeypot label per language, Swedish by default', () => {
    expect(spamText().honeypot).toBe('Lämna detta fält tomt')
    expect(spamText('en').honeypot).toBe('Leave this field empty')
    expect(spamText('nb').honeypot).toBe('La dette feltet stå tomt')
    expect(spamText('de' as never).honeypot).toBe('Lämna detta fält tomt')
  })

  it('has API error texts per language, Swedish for an unknown one', () => {
    expect(spamErrorText('nb').failed).toBe('Verifiseringen mislyktes. Prøv igjen.')
    expect(spamErrorText('en').rateLimited).toContain('several messages')
    expect(spamErrorText('de' as never)).toEqual(ERROR_TEXT.sv)
    expect(Object.keys(ERROR_TEXT.nb)).toEqual(Object.keys(ERROR_TEXT.sv))
  })
})
