/** Reglas puras de las etiquetas de cocina de un restaurante (búsqueda de locales). */

export const MAX_CUISINE_TAGS = 5;

/** Catálogo cerrado (espejo del backend): valor de la API y nombre legible. */
export const CUISINE_TAGS: readonly { readonly value: string; readonly label: string }[] = [
  { value: 'mariscos', label: 'Mariscos' },
  { value: 'comida_tipica', label: 'Comida típica' },
  { value: 'parrilla', label: 'Parrilla' },
  { value: 'pollo', label: 'Pollo' },
  { value: 'pizza', label: 'Pizza' },
  { value: 'hamburguesas', label: 'Hamburguesas' },
  { value: 'comida_rapida', label: 'Comida rápida' },
  { value: 'cafeteria', label: 'Cafetería' },
  { value: 'postres', label: 'Postres' },
  { value: 'vegetariana', label: 'Vegetariana' },
  { value: 'internacional', label: 'Internacional' },
  { value: 'bebidas', label: 'Bebidas' },
];

export const CUISINE_TAGS_HELP =
  'Sirven para que los clientes encuentren el local al buscar, por ejemplo, “mariscos”.';

export const CUISINE_TAGS_TOO_MANY = `Elige máximo ${MAX_CUISINE_TAGS} etiquetas.`;

const VALID_VALUES: ReadonlySet<string> = new Set(CUISINE_TAGS.map((t) => t.value));

/** Nombre legible de una etiqueta; si no es del catálogo devuelve el valor tal cual. */
export function cuisineTagLabel(value: string): string {
  return CUISINE_TAGS.find((t) => t.value === value)?.label ?? value;
}

/** Agrega o quita una etiqueta (sin límite: la validación avisa al pasar de 5). */
export function toggleCuisineTag(selected: readonly string[], value: string): string[] {
  return selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value];
}

/** Contador «n de 5». */
export function cuisineTagsCounter(selected: readonly string[]): string {
  return `${selected.length} de ${MAX_CUISINE_TAGS}`;
}

/** Devuelve el mensaje de error o `undefined` si la selección es válida. */
export function validateCuisineTags(selected: readonly string[]): string | undefined {
  if (selected.length > MAX_CUISINE_TAGS) return CUISINE_TAGS_TOO_MANY;
  if (new Set(selected).size !== selected.length) return 'No repitas etiquetas.';
  if (selected.some((v) => !VALID_VALUES.has(v))) return 'Hay etiquetas que no son válidas.';
  return undefined;
}
