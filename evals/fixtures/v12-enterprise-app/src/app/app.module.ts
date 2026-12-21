import { Component, NgModule, Input } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
@Component({ selector: 'app-root', template: '<div *ngIf="title">{{ title }}</div><li *ngFor="let i of items">{{ i }}</li>' })
export class AppComponent { @Input() title = 'fixture'; items = [1, 2]; constructor(private zone: NgZoneLike) {} }
type NgZoneLike = unknown;
@NgModule({ declarations: [AppComponent], imports: [BrowserModule.withServerTransition({ appId: 'x' })], entryComponents: [], bootstrap: [AppComponent] })
export class AppModule {}
