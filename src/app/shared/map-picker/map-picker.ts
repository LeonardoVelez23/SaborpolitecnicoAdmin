import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type * as Leaflet from 'leaflet';
import {
  geolocationErrorMessage,
  initialMapView,
  parsePosition,
  POSITION_ZOOM,
  toFormPosition,
} from './map-picker-rules';

export interface PickedPosition {
  latitud: string;
  longitud: string;
}

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

/** Hoja de Leaflet (bundle aparte de angular.json, sin inyectar): se añade una sola vez. */
function ensureLeafletCss(): void {
  if (typeof document === 'undefined' || document.getElementById('leaflet-css')) return;
  const link = document.createElement('link');
  link.id = 'leaflet-css';
  link.rel = 'stylesheet';
  link.href = 'leaflet.css';
  document.head.appendChild(link);
}

/**
 * Selector de ubicación en mapa (Leaflet + OpenStreetMap). Solo emite y recibe coordenadas
 * en texto; los campos del formulario siguen siendo la fuente de verdad. Leaflet se carga
 * con import dinámico al crearse y el mapa se destruye al desmontarse.
 */
@Component({
  selector: 'sh-map-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './map-picker.html',
  styleUrl: './map-picker.css',
})
export class MapPicker {
  readonly latitud = input('');
  readonly longitud = input('');
  readonly positionChange = output<PickedPosition>();

  protected readonly status = signal<string | undefined>(undefined);
  protected readonly locating = signal(false);

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('map');
  private lib: typeof Leaflet | undefined;
  private map: Leaflet.Map | undefined;
  private marker: Leaflet.Marker | undefined;
  private destroyed = false;
  private readonly reduceMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private lastEmitted = '';

  constructor() {
    afterNextRender(() => void this.init());
    effect(() => {
      this.latitud();
      this.longitud();
      this.syncFromInputs();
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.map?.remove();
      this.map = undefined;
      this.marker = undefined;
    });
  }

  /** Cuando cambian los campos, mueve el marcador. */
  private syncFromInputs(): void {
    if (!this.map || !this.lib) return;
    const key = `${this.latitud()}|${this.longitud()}`;
    if (key === this.lastEmitted) return;
    const position = parsePosition(this.latitud(), this.longitud());
    if (!position) {
      this.marker?.remove();
      this.marker = undefined;
      return;
    }
    this.placeMarker(position.lat, position.lng);
    this.map.setView([position.lat, position.lng], this.map.getZoom(), { animate: false });
  }

  protected useMyLocation(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.status.set(geolocationErrorMessage(undefined));
      return;
    }
    this.locating.set(true);
    this.status.set('Buscando tu ubicación…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.locating.set(false);
        this.status.set(undefined);
        this.setPosition(pos.coords.latitude, pos.coords.longitude, true);
      },
      (err) => {
        this.locating.set(false);
        this.status.set(geolocationErrorMessage(err?.code));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  }

  private async init(): Promise<void> {
    try {
      ensureLeafletCss();
      const mod = await import('leaflet');
      const L = mod.default ?? mod;
      if (this.destroyed) return;
      this.lib = L as typeof Leaflet;
      const view = initialMapView(this.latitud(), this.longitud());
      const map = this.lib.map(this.host().nativeElement, {
        center: [view.lat, view.lng],
        zoom: view.zoom,
        zoomAnimation: !this.reduceMotion,
        fadeAnimation: !this.reduceMotion,
        markerZoomAnimation: !this.reduceMotion,
        inertia: !this.reduceMotion,
      });
      this.map = map;
      this.lib.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
      if (view.hasMarker) this.placeMarker(view.lat, view.lng);
      this.syncFromInputs();
      map.on('click', (e: Leaflet.LeafletMouseEvent) => {
        this.setPosition(e.latlng.lat, e.latlng.lng, false);
      });
      // El diálogo se abre después de crear el mapa: recalcula el tamaño.
      setTimeout(() => this.map?.invalidateSize(false), 0);
    } catch {
      this.status.set('No se pudo cargar el mapa. Escribe las coordenadas en los campos.');
    }
  }

  private placeMarker(lat: number, lng: number): void {
    if (!this.map || !this.lib) return;
    if (this.marker) {
      this.marker.setLatLng([lat, lng]);
      return;
    }
    const icon = this.lib.divIcon({
      className: 'map-picker__pin',
      iconSize: [26, 26],
      iconAnchor: [3, 26],
    });
    const marker = this.lib
      .marker([lat, lng], {
        icon,
        draggable: true,
        title: 'Ubicación de la sucursal (arrastra para mover)',
        alt: 'Ubicación de la sucursal',
      })
      .addTo(this.map);
    marker.on('dragend', () => {
      const p = marker.getLatLng();
      this.setPosition(p.lat, p.lng, false);
    });
    this.marker = marker;
  }

  private setPosition(lat: number, lng: number, recenter: boolean): void {
    const form = toFormPosition(lat, lng);
    this.lastEmitted = `${form.latitud}|${form.longitud}`;
    const latNum = Number(form.latitud);
    const lngNum = Number(form.longitud);
    this.placeMarker(latNum, lngNum);
    if (recenter && this.map) {
      this.map.setView([latNum, lngNum], POSITION_ZOOM, { animate: false });
    }
    this.positionChange.emit(form);
  }
}
