type Translate = (key: string) => string

export const confirmsAccountDeletion = (value: string, t: Translate): boolean =>
  value.trim().toLocaleLowerCase() === t('DELETE').toLocaleLowerCase()
