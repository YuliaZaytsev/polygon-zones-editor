import { ChangeDetectionStrategy, Component } from '@angular/core';
import { EditorComponent } from './editor/editor.component';

@Component({
  selector: 'app-root',
  imports: [EditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-editor />',
})
export class AppComponent {}
