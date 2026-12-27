import 'reflect-metadata'
import { validate } from 'class-validator'
import { plainToInstance } from 'class-transformer'
import { SendContactMessageDto } from '../send-contact-message.dto'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const validContactMessage = {
  name: 'Jane Doe',
  email: 'jane@example.com',
  subject: 'Ring sizing question',
  message: 'Hello,\nwhat sizes do you have?',
}

async function findErrorFor(fieldName: string, fieldValue: string) {
  const dto = plainToInstance(SendContactMessageDto, {
    ...validContactMessage,
    [fieldName]: fieldValue,
  })
  const errors = await validate(dto)
  return errors.find((error) => error.property === fieldName)
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/contact')
  await $allureSubSuite('send-contact-message.dto')
  await $allureSeverity('critical')
})

describe('SendContactMessageDto single-line fields (#760)', () => {
  it('accepts a normal message whose body has line breaks', async () => {
    const dto = plainToInstance(SendContactMessageDto, validContactMessage)
    expect(await validate(dto)).toHaveLength(0)
  })

  it.each(['name', 'subject'])(
    'accepts %s with punctuation and non-Latin letters',
    async (fieldName) => {
      expect(await findErrorFor(fieldName, 'Дарья & José <3')).toBeUndefined()
    },
  )

  it.each([
    ['name', 'Jane\r\nBcc: victim@example.com'],
    ['name', 'Jane\u0000'],
    ['subject', 'Order help\nInjected line'],
    ['subject', 'Order help\tTabbed'],
    ['subject', 'Order help\u007f'],
  ])('rejects %s containing a line break or control character', async (fieldName, fieldValue) => {
    expect(await findErrorFor(fieldName, fieldValue)).toBeDefined()
  })
})
