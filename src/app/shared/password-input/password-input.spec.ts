import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PasswordInput } from './password-input';

@Component({
  imports: [PasswordInput],
  template: `
    <form (submit)="submitted = true; $event.preventDefault()">
      <label for="pw">Clave</label>
      <sh-password-input>
        <input id="pw" type="password" autocomplete="current-password" />
      </sh-password-input>
    </form>
  `,
})
class Host {
  submitted = false;
}

describe('PasswordInput', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    return {
      fixture,
      input: el.querySelector('input') as HTMLInputElement,
      button: el.querySelector('button') as HTMLButtonElement,
    };
  }

  it('alterna el tipo del input y conserva su id y autocomplete', async () => {
    const { fixture, input, button } = await setup();
    expect(input.type).toBe('password');
    button.click();
    await fixture.whenStable();
    expect(input.type).toBe('text');
    expect(input.id).toBe('pw');
    expect(input.autocomplete).toBe('current-password');
    button.click();
    await fixture.whenStable();
    expect(input.type).toBe('password');
  });

  it('cambia aria-label y aria-pressed', async () => {
    const { fixture, button } = await setup();
    expect(button.getAttribute('aria-label')).toBe('Mostrar contraseña');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-label')).toBe('Ocultar contraseña');
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('es type=button y no envía el formulario', async () => {
    const { fixture, button } = await setup();
    expect(button.type).toBe('button');
    button.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.submitted).toBe(false);
  });
});
