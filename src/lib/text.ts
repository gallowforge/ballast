/**
 * A name to compare by: lower case, one form for each letter, and no accents on Latin, Greek and
 * Cyrillic letters. In other scripts a mark is part of the letter, and stays.
 */
export function plain(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/(?<=[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu, '')
    .replace(/\u0131/g, 'i')
    .normalize('NFC');
}
