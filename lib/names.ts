// Order-insensitive, accent-insensitive name key, so "Zheng Qinwen", "Qinwen Zheng"
// and "ZHENG, Qinwen" all match.
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .replace(/,/g, ' ')
    .replace(/[^a-z\s-]/g, '')
    .split(/[\s-]+/)
    .filter(Boolean)
    .sort()
    .join(' ')
}
