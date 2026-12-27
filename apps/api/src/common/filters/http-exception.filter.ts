import { ExceptionFilter, Catch, ArgumentsHost, HttpException } from '@nestjs/common'
import type { Request, Response } from 'express'

@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse<Response>()
    const request = ctx.getRequest<Request>()
    const statusCode = exception.getStatus()
    const exceptionResponse = exception.getResponse()
    const message =
      typeof exceptionResponse === 'object' && 'message' in exceptionResponse
        ? (exceptionResponse as { message: string }).message
        : exception.message
    // A stable machine-readable code (e.g. PASSWORD_BREACHED) lets clients translate the
    // error instead of showing the English message (#765).
    const errorCode =
      typeof exceptionResponse === 'object' &&
      'errorCode' in exceptionResponse &&
      typeof (exceptionResponse as { errorCode: unknown }).errorCode === 'string'
        ? (exceptionResponse as { errorCode: string }).errorCode
        : undefined

    response.status(statusCode).json({
      statusCode,
      message,
      ...(errorCode ? { errorCode } : {}),
      path: request.url,
      timestamp: new Date().toISOString(),
    })
  }
}
