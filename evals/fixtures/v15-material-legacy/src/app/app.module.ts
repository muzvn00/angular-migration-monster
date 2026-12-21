import { Component, NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { MatLegacyButtonModule } from '@angular/material/legacy-button';
import { MatLegacyDialogModule } from '@angular/material/legacy-dialog';
import { StoreModule } from '@ngrx/store';
@Component({ selector: 'app-root', template: '<div *ngIf="ready">ok</div>' })
export class AppComponent { ready = true; }
@NgModule({ declarations: [AppComponent], imports: [BrowserModule, MatLegacyButtonModule, MatLegacyDialogModule, StoreModule.forRoot({})], bootstrap: [AppComponent] })
export class AppModule {}
