import { describe, expect, it } from 'vitest'
import { fieldLabel, readableProblem, readableProblems } from './bulkErrors'

describe('bulk order problems in people\'s words', () => {
  it('names the field as the form does (receiver / line numbers from 1)', () => {
    expect(fieldLabel('receivers[1].lines[0].qty')).toBe('Receiver 2 · Line 1 · Quantity')
    expect(fieldLabel('address.pincode')).toBe('Pincode')
    expect(fieldLabel('billingAddress.city')).toBe('Billing city')
    expect(fieldLabel('receivers[2].receiverPhone')).toBe('Receiver 3 · Receiver phone')
    expect(fieldLabel('somethingNew')).toBe('somethingNew')
  })

  it('turns the server wording into what to do', () => {
    expect(readableProblem({ field: 'receiverPhone', message: 'receiverPhone is required' })).toBe('Receiver phone: please fill this in')
    expect(readableProblem({ field: 'lines[0].qty', message: 'lines[0].qty must be a whole number from 1 to 100000' }))
      .toBe('Line 1 · Quantity: should be a whole number from 1 to 100000')
    expect(readableProblem({ field: 'address.pincode', message: 'address.pincode must be 6 digits (not starting with 0)' }))
      .toBe('Pincode: should be 6 digits (not starting with 0)')
    expect(readableProblem({ field: 'priority', message: 'priority must be one of: Normal, Fast-track' })).toBe('Priority: pick one of: Normal, Fast-track')
    expect(readableProblem({ field: 'note', message: 'note must be at most 500 characters' })).toBe('Special instructions: too long: at most 500 characters')
    expect(readableProblem({ field: 'neededBy', message: 'neededBy must be a date as YYYY-MM-DD' })).toBe('Needed by: please pick a date')
  })

  it('keeps a message that is already a sentence, under its field name', () => {
    expect(readableProblem({ field: 'lines[1].pepCode', message: 'MCaf999 is not on the Bulk Orders SKU list: ask the masters team' }))
      .toBe('Line 2 · SKU: MCaf999 is not on the Bulk Orders SKU list: ask the masters team')
    expect(readableProblem({ message: 'Something else went wrong' })).toBe('Something else went wrong')
  })

  it('a list: readable, each once, anything else = none', () => {
    expect(readableProblems([{ field: 'orderedBy', message: 'orderedBy is required' }, { field: 'orderedBy', message: 'orderedBy is required' }])).toEqual(['Ordered by: please fill this in'])
    expect(readableProblems(null)).toEqual([])
  })
})
