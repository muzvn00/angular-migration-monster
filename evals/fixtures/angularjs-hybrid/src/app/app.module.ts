import { NgModule } from '@angular/core';
import { UpgradeModule } from '@angular/upgrade/static';
@NgModule({ imports: [UpgradeModule] })
export class AppModule { constructor(private upgrade: UpgradeModule) {} ngDoBootstrap() { this.upgrade.bootstrap(document.body, ['portal']); } }
