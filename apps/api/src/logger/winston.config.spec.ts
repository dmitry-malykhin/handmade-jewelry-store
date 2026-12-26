import { Writable } from 'node:stream'
import { WinstonModule } from 'nest-winston'
import * as winston from 'winston'
import { promoteStructuredEventName } from './winston.config'

function createCapturingNestLogger() {
  const writtenLines: string[] = []
  const capturingStream = new Writable({
    write(chunk: Buffer, _encoding, onWritten) {
      writtenLines.push(chunk.toString())
      onWritten()
    },
  })
  const nestLogger = WinstonModule.createLogger({
    format: winston.format.combine(promoteStructuredEventName(), winston.format.json()),
    transports: [new winston.transports.Stream({ stream: capturingStream })],
  })
  const readEntries = () =>
    writtenLines.map((writtenLine) => JSON.parse(writtenLine) as Record<string, unknown>)
  return { nestLogger, readEntries }
}

describe('promoteStructuredEventName (#734)', () => {
  it('puts the event name of an object message into the log message', () => {
    const { nestLogger, readEntries } = createCapturingNestLogger()

    nestLogger.warn(
      { msg: 'auth.refresh_token_reuse', familyId: 'family-1', userId: 'user-1' },
      'AuthService',
    )

    expect(readEntries()).toEqual([
      expect.objectContaining({
        level: 'warn',
        message: 'auth.refresh_token_reuse',
        context: 'AuthService',
        familyId: 'family-1',
        userId: 'user-1',
      }),
    ])
    expect(readEntries()[0]).not.toHaveProperty('msg')
  })

  it('leaves a plain string message and its metadata unchanged', () => {
    const { nestLogger, readEntries } = createCapturingNestLogger()

    nestLogger.log('Order created', 'OrdersService')

    expect(readEntries()).toEqual([
      expect.objectContaining({ message: 'Order created', context: 'OrdersService' }),
    ])
  })

  it('keeps msg as a field when the entry already has a message', () => {
    const { nestLogger, readEntries } = createCapturingNestLogger()

    nestLogger.warn({ message: 'Request failed', msg: 'upstream detail' }, 'HTTP')

    expect(readEntries()[0]).toEqual(
      expect.objectContaining({ message: 'Request failed', msg: 'upstream detail' }),
    )
  })
})
