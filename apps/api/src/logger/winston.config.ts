import * as winston from 'winston'

// #734: nest-winston spreads an object message (`logger.warn({ msg: 'auth.x', ...fields })`)
// into metadata and leaves `message` undefined, so the event name never reached the log
// line's message. Promote it so Loki/Grafana queries and alerts can match on `message`.
export const promoteStructuredEventName = winston.format((logEntry) => {
  if (
    (logEntry.message === undefined || logEntry.message === '') &&
    typeof logEntry.msg === 'string'
  ) {
    logEntry.message = logEntry.msg
    delete logEntry.msg
  }
  return logEntry
})

export function createWinstonLogger(): winston.LoggerOptions {
  const isProduction = process.env.NODE_ENV === 'production'

  const consoleTransport = new winston.transports.Console({
    format: isProduction
      ? winston.format.combine(
          promoteStructuredEventName(),
          winston.format.timestamp(),
          winston.format.json(),
        )
      : winston.format.combine(
          promoteStructuredEventName(),
          winston.format.colorize(),
          winston.format.timestamp({ format: 'HH:mm:ss' }),
          winston.format.printf(({ level, message, timestamp, context, ...rest }) => {
            const meta = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : ''
            return `${timestamp} [${context ?? 'App'}] ${level}: ${message}${meta}`
          }),
        ),
  })

  return {
    level: isProduction ? 'info' : 'debug',
    transports: [consoleTransport],
    // Prevent logger errors from crashing the application
    exitOnError: false,
  }
}
