import { Component, NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { AgmCoreModule } from '@agm/core';
@Component({ selector: 'app-root', template: '<div *ngIf="ready">ok</div>' })
export class AppComponent { ready = true; }
@NgModule({ declarations: [AppComponent], imports: [BrowserModule, AgmCoreModule.forRoot({ apiKey: 'FIXTURE_PLACEHOLDER' })], bootstrap: [AppComponent] })
export class AppModule {}
