import {
  CUISINE_TAGS,
  cuisineTagLabel,
  cuisineTagsCounter,
  MAX_CUISINE_TAGS,
  toggleCuisineTag,
  validateCuisineTags,
} from './cuisine-tags-rules';

describe('cuisine-tags-rules', () => {
  it('el catálogo tiene 12 etiquetas con nombres legibles', () => {
    expect(CUISINE_TAGS).toHaveLength(12);
    expect(cuisineTagLabel('comida_tipica')).toBe('Comida típica');
    expect(cuisineTagLabel('cafeteria')).toBe('Cafetería');
    expect(cuisineTagLabel('otra')).toBe('otra');
  });

  it('alterna etiquetas y cuenta «n de 5»', () => {
    const one = toggleCuisineTag([], 'pizza');
    expect(one).toEqual(['pizza']);
    expect(toggleCuisineTag(one, 'pizza')).toEqual([]);
    expect(cuisineTagsCounter(['pizza', 'pollo'])).toBe(`2 de ${MAX_CUISINE_TAGS}`);
  });

  it('valida máximo, repetidos y valores fuera del catálogo', () => {
    expect(validateCuisineTags([])).toBeUndefined();
    expect(
      validateCuisineTags(['pizza', 'pollo', 'postres', 'bebidas', 'parrilla']),
    ).toBeUndefined();
    expect(
      validateCuisineTags(['pizza', 'pollo', 'postres', 'bebidas', 'parrilla', 'mariscos']),
    ).toContain('máximo 5');
    expect(validateCuisineTags(['pizza', 'pizza'])).toContain('repitas');
    expect(validateCuisineTags(['sushi'])).toContain('válidas');
  });
});
