export interface PasswordRequirement {
  readonly id: 'length' | 'uppercase' | 'number' | 'special';
  readonly label: string;
  readonly met: boolean;
}

interface PasswordRule {
  readonly id: PasswordRequirement['id'];
  readonly label: string;
  readonly message: string;
  readonly test: (value: string) => boolean;
}

/**
 * Política de contraseñas del backend (`../backend/src/utils/password.js`, RNF-05):
 * al menos 8 caracteres, una mayúscula (A-Z), un número (0-9) y un carácter especial.
 */
const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    id: 'length',
    label: 'Al menos 8 caracteres',
    message: 'La contraseña debe tener al menos 8 caracteres.',
    test: (value) => value.length >= 8,
  },
  {
    id: 'uppercase',
    label: 'Una letra mayúscula (A–Z)',
    message: 'La contraseña debe incluir al menos una letra mayúscula.',
    test: (value) => /[A-Z]/.test(value),
  },
  {
    id: 'number',
    label: 'Un número (0–9)',
    message: 'La contraseña debe incluir al menos un número.',
    test: (value) => /[0-9]/.test(value),
  },
  {
    id: 'special',
    label: 'Un carácter especial (p. ej. ! # $ %)',
    message: 'La contraseña debe incluir al menos un carácter especial.',
    test: (value) => /[^A-Za-z0-9]/.test(value),
  },
];

/** Estado en vivo de cada requisito de la política de contraseñas (RNF-05). */
export function passwordRequirements(value: string): readonly PasswordRequirement[] {
  return PASSWORD_RULES.map(({ id, label, test }) => ({
    id,
    label,
    met: test(value),
  }));
}

/** Devuelve el mensaje del primer requisito incumplido, o `undefined` si cumple todos. */
export function passwordPolicyError(value: string): string | undefined {
  for (const rule of PASSWORD_RULES) {
    if (!rule.test(value)) return rule.message;
  }
  return undefined;
}
