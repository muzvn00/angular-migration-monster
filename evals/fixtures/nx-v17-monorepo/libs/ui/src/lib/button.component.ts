import { Component, Input } from '@angular/core';
import { NgIf } from '@angular/common';
@Component({ standalone: true, selector: 'ui-button', imports: [NgIf], template: '<button *ngIf="label">{{label}}</button>' })
export class ButtonComponent { @Input() label = ''; }
