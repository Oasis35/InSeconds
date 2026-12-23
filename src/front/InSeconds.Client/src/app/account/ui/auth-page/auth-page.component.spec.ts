import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthPageComponent } from './auth-page.component';

@Component({ imports: [AuthPageComponent], template: '<app-auth-page heading="Connexion"><p id="body">Contenu</p></app-auth-page>' })
class HostComponent {}

describe('AuthPageComponent', () => {
  it('porte le titre de la page en h1 et projette le contenu', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')!.textContent).toBe('Connexion');
    expect(element.querySelector('main #body')!.textContent).toBe('Contenu');
  });
});
