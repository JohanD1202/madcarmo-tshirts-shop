import { AppError } from '@/lib/errors/app_error'

export type ActionState = {
  error?: string
  success?: string
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof AppError ? err.message : fallback
}
