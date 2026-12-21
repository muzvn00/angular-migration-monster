import { Component } from '@angular/core';
@Component({ standalone: true, selector: 'app-root', template: '@if (ok) { <p>ok</p> }' })
export class AppComponent { ok = true; }
