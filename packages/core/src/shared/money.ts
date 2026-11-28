/**
 * Money is always an integer number of centavos (1 PHP = 100 centavos).
 * Floats never represent money anywhere in the system.
 */
export type Centavos = number

export function pesosToCentavos(pesos: number): Centavos {
  return Math.round(pesos * 100)
}

export function formatPeso(amount: Centavos): string {
  const pesos = amount / 100
  return `₱${pesos.toLocaleString('en-PH', {
    minimumFractionDigits: amount % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}
