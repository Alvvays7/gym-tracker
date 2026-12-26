// Checks and completes the numbers printed under food barcodes: EAN-13, UPC-A, EAN-8, and UPC-E.
export function hasValidCheck(code) {
  const digits = [...code].map(Number).reverse();
  return digits.reduce((sum, digit, index) => sum + digit * (index % 2 ? 3 : 1), 0) % 10 === 0;
}

// Small packs print a shortened UPC. The full number is what databases store.
export function expandShort(system, digits, check) {
  const [a, b, c, d, e, last] = digits;
  const middle = last <= '2' ? a + b + last + '0000' + c + d + e
    : last === '3' ? a + b + c + '00000' + d + e
      : last === '4' ? a + b + c + d + '00000' + e : a + b + c + d + e + '0000' + last;
  const code = '0' + system + middle + check;
  return hasValidCheck(code) ? code : null;
}

// Accepts a typed number and returns the full code, or null when a digit is wrong.
export function readCode(text) {
  const code = text.replace(/[\s-]/g, '');
  if (!/^(?:\d{8}|\d{12,13})$/.test(code)) return null;
  if (hasValidCheck(code)) return code.length === 12 ? '0' + code : code;
  return code.length === 8 && /^[01]/.test(code) ? expandShort(code[0], code.slice(1, 7), code[7]) : null;
}
