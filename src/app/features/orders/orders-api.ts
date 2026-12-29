import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { API_BASE_URL, ApiResponse } from '../../core/api/api';

export type OrderStatus =
  | 'solicitado'
  | 'confirmado'
  | 'en preparación'
  | 'listo'
  | 'en camino'
  | 'entregado'
  | 'cancelado';
export type AssistedModality = 'presencial' | 'en línea';
export type Modality = AssistedModality | 'domicilio';
export type PaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia';
export type PaymentStatus = 'pendiente' | 'aprobado' | 'rechazado' | 'reembolsado';
export type AffiliationStatus = 'activo' | 'bloqueado' | 'retirado';

export interface PersonRef {
  id: number;
  nombres?: string;
  apellidos?: string;
  identificacion?: string;
  correo_electronico?: string;
  telefono?: string | null;
  es_consumidor_final?: boolean;
}

export interface TableRef {
  id: number;
  nombre: string;
}

export interface OrderLine {
  id: number;
  producto_id: number;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  /** Nota del cliente para este producto (máx. 140) o `null`. */
  nota?: string | null;
  producto?: { id: number; codigo?: string; nombre: string } | null;
}

export interface Order {
  id: number;
  fecha: string;
  hora: string;
  modalidad: Modality;
  estado: OrderStatus;
  valor_total: number;
  cliente_id: number;
  empleado_id: number | null;
  empleado_preparacion_id: number | null;
  sucursal_id: number;
  mesa_id?: number | null;
  /** Hora de retiro programada (ISO) o `null` = «lo antes posible». */
  hora_retiro?: string | null;
  /** Momento en que el sistema avisó que el pedido lleva demasiado sin confirmar (RF-102). */
  aviso_demora_en?: string | null;
  /** Pedido en línea que exige código de retiro al entregar (RF-98). */
  requiere_codigo?: boolean;
  /** El código agotó los 5 intentos: solo un admin entrega sin código. */
  codigo_bloqueado?: boolean;
  /** Distancia haversine al punto de entrega en km (solo domicilio; nunca dirección, RN-93). */
  distancia_km?: number | null;
  /** Costo de envío congelado en el pedido (RN-90). */
  costo_envio?: number;
  /** Empleado repartidor asignado a la entrega (RN-91). */
  repartidor_id?: number | null;
  /** Momento en que el repartidor marcó el pedido en camino (M14). */
  en_camino_en?: string | null;
  createdAt: string;
  cliente?: PersonRef | null;
  mesa?: TableRef | null;
  empleadoResponsable?: PersonRef | null;
  empleadoPreparacion?: PersonRef | null;
  repartidor?: PersonRef | null;
  detalles: OrderLine[];
}

export interface Payment {
  id: number;
  pedido_id: number;
  fecha: string;
  valor: number;
  metodo_pago: PaymentMethod;
  numero_referencia: string | null;
  estado: PaymentStatus;
}

export interface Product {
  id: number;
  codigo: string;
  nombre: string;
  precio: number;
  cantidad_disponible: number;
  estado: 'disponible' | 'no disponible';
}

export interface ClientMatch {
  id: number;
  nombres: string;
  apellidos: string;
  /** Estado de la afiliación al restaurante de quien busca; `null` si no está afiliado. */
  afiliacion: AffiliationStatus | null;
}

export interface OrderUpdate {
  estado?: OrderStatus;
  empleado_id?: number | null;
  empleado_preparacion_id?: number | null;
  /** Código de retiro de 4 dígitos requerido al entregar pedidos en línea (RF-98). */
  codigo_retiro?: string;
  /** Entrega sin código de un pedido bloqueado; solo admin. */
  entrega_sin_codigo?: boolean;
}

export interface PaymentInput {
  metodo_pago: PaymentMethod;
  numero_referencia: string | null;
}

export interface AssistedOrderInput {
  cliente_id: number;
  modalidad: AssistedModality;
  detalles: { producto_id: number; cantidad: number }[];
}

/** Pedidos, pagos, productos y clientes para el tablero (RF-14 a RF-24). */
@Injectable({ providedIn: 'root' })
export class OrdersApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL);

  orders(): Promise<Order[]> {
    return data(this.http.get<ApiResponse<Order[]>>(`${this.baseUrl}/pedidos`));
  }

  payments(): Promise<Payment[]> {
    return data(this.http.get<ApiResponse<Payment[]>>(`${this.baseUrl}/pagos`));
  }

  updateOrder(id: number, changes: OrderUpdate): Promise<Order> {
    return data(this.http.put<ApiResponse<Order>>(`${this.baseUrl}/pedidos/${id}`, changes));
  }

  /** Asigna o libera el repartidor de un pedido a domicilio (`PUT /entregas/:id/repartidor`, solo admin). */
  assignCourier(orderId: number, repartidorId: number | null): Promise<Order> {
    return data(
      this.http.put<ApiResponse<Order>>(`${this.baseUrl}/entregas/${orderId}/repartidor`, {
        repartidor_id: repartidorId,
      }),
    );
  }

  /** Registra el pago del pedido como aprobado (cobro en caja). */
  registerPayment(order: Order, input: PaymentInput): Promise<Payment> {
    return data(
      this.http.post<ApiResponse<Payment>>(`${this.baseUrl}/pagos`, {
        pedido_id: order.id,
        fecha: new Date().toISOString(),
        valor: order.valor_total,
        metodo_pago: input.metodo_pago,
        numero_referencia: input.numero_referencia,
        estado: 'aprobado',
      }),
    );
  }

  /** Aprueba un pago pendiente o rechazado con el método y la referencia del cobro. */
  approvePayment(payment: Payment, input: PaymentInput): Promise<Payment> {
    return data(
      this.http.put<ApiResponse<Payment>>(`${this.baseUrl}/pagos/${payment.id}`, {
        metodo_pago: input.metodo_pago,
        numero_referencia: input.numero_referencia,
        estado: 'aprobado',
      }),
    );
  }

  products(sucursalId: number | null | undefined): Promise<Product[]> {
    const params = sucursalId ? new HttpParams().set('sucursal_id', sucursalId) : undefined;
    return data(this.http.get<ApiResponse<Product[]>>(`${this.baseUrl}/productos`, { params }));
  }

  /** Busca un cliente por identificación o correo exactos (RF-44). Devuelve `null` si no existe (404). */
  async findClient(query: string): Promise<ClientMatch | null> {
    const params = new HttpParams().set('q', query.trim());
    try {
      return await data(
        this.http.get<ApiResponse<ClientMatch>>(`${this.baseUrl}/clientes/buscar`, { params }),
      );
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 404) return null;
      throw e;
    }
  }

  createAssistedOrder(input: AssistedOrderInput): Promise<Order> {
    return data(this.http.post<ApiResponse<Order>>(`${this.baseUrl}/pedidos`, input));
  }
}

async function data<T>(request: Observable<ApiResponse<T>>): Promise<T> {
  return (await firstValueFrom(request)).data;
}
