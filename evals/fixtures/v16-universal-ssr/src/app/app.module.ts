import { Component, NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';

@Component({ selector: 'app-root', template: '<div *ngIf="ready">ok</div>' })
export class AppComponent { ready = true; }
@NgModule({ declarations: [AppComponent], imports: [BrowserModule.withServerTransition({ appId: 'serverApp' })], bootstrap: [AppComponent] })
export class AppModule {}
