import { Component, Input, Output, EventEmitter } from '@angular/core';
@Component({ standalone: true, selector: 'acme-badge', template: '{{ text }}' })
export class BadgeComponent { @Input() text = ''; @Output() clicked = new EventEmitter<void>(); }
