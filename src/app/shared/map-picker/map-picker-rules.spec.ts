import { describe, expect, it } from 'vitest';
import {
  formatCoordinate,
  geolocationErrorMessage,
  initialMapView,
  parsePosition,
  roundCoordinate,
  toFormPosition,
} from './map-picker-rules';

describe('map-picker-rules', () => {
  it('redondea a 6 decimales', () => {
    expect(roundCoordinate(-0.18065349)).toBe(-0.180653);
    expect(formatCoordinate(-78.4678)).toBe('-78.4678');
    expect(formatCoordinate(3)).toBe('3');
  });

  it('centro inicial: Quito sin coordenadas, zoom 12', () => {
    expect(initialMapView('', '')).toEqual({
      lat: -0.1807,
      lng: -78.4678,
      zoom: 12,
      hasMarker: false,
    });
  });

  it('centro inicial: coordenadas existentes con zoom 17', () => {
    expect(initialMapView('-1.5', '-78.1')).toEqual({
      lat: -1.5,
      lng: -78.1,
      zoom: 17,
      hasMarker: true,
    });
  });

  it('coordenadas inválidas o incompletas no dan punto', () => {
    expect(parsePosition('91', '0')).toBeUndefined();
    expect(parsePosition('abc', '0')).toBeUndefined();
    expect(parsePosition('1', '')).toBeUndefined();
    expect(initialMapView('91', '0').hasMarker).toBe(false);
  });

  it('convierte un punto del mapa a texto de formulario y normaliza la longitud', () => {
    expect(toFormPosition(-0.1806534, -78.4678349)).toEqual({
      latitud: '-0.180653',
      longitud: '-78.467835',
    });
    expect(toFormPosition(0, 190).longitud).toBe('-170');
  });

  it('mensajes de geolocalización', () => {
    expect(geolocationErrorMessage(1)).toContain('permiso');
    expect(geolocationErrorMessage(3)).toContain('tiempo');
    expect(geolocationErrorMessage(undefined)).toContain('navegador');
  });
});
