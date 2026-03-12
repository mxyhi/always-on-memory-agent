export function getUserDisplayName(email: string): string {
  const localPart = email.split('@')[0]?.trim()

  return localPart ? localPart : 'Current User'
}
