const SUPERSCRIPT_DIGITS: Readonly<Record<string, string>> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹'
}

const ISOTOPES = new Set([
  '2H',
  '3H',
  '10B',
  '11B',
  '11C',
  '13C',
  '14C',
  '13N',
  '15N',
  '17O',
  '18O',
  '18F',
  '23Na',
  '25Mg',
  '31P',
  '32P',
  '33P',
  '33S',
  '34S',
  '35Cl',
  '36S',
  '37Cl',
  '43Ca',
  '44Ca',
  '56Fe',
  '57Fe',
  '64Cu',
  '64Zn',
  '65Zn',
  '68Ga',
  '75Se',
  '77Se',
  '79Br',
  '81Br',
  '82Rb',
  '89Y',
  '89Zr',
  '90Zr',
  '90Y',
  '99mTc',
  '99Tc',
  '111In',
  '123I',
  '124I',
  '125I',
  '131I',
  '137Cs',
  '153Sm',
  '177Lu',
  '211At',
  '223Ra',
  '225Ac'
])

const ISOTOPE_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${[...ISOTOPES]
    .sort((left, right) => right.length - left.length || left.localeCompare(right))
    .join('|')})(?![\\p{L}\\p{N}])`,
  'gu'
)

const toSuperscriptMass = (mass: string): string =>
  [...mass]
    .map((character) => SUPERSCRIPT_DIGITS[character] ?? (character === 'm' ? 'ᵐ' : character))
    .join('')

/**
 * Formats conventional isotope labels for display without changing stored identifiers.
 * NFKC search normalization folds the superscripts back to ordinary digits, so both
 * "13C-MFA" and "¹³C-MFA" continue to match the same resource.
 */
export const formatScientificNotation = (value: string): string =>
  value.replace(ISOTOPE_PATTERN, (isotope) => {
    const match = /^(\d+)(m?)([A-Z][a-z]?)$/u.exec(isotope)
    return match ? `${toSuperscriptMass(`${match[1]}${match[2]}`)}${match[3]}` : isotope
  })
