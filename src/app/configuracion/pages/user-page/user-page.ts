import { ChangeDetectionStrategy, ChangeDetectorRef, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, inject, signal, ViewChild } from '@angular/core';
import { AuthService } from '../../../../services/auth.service';
import { DatePipe } from '@angular/common';
import { ChangePasswordComponent } from "../../components/user/change-password/change-password.component";
import { Modal } from 'bootstrap';
import { Router } from '@angular/router';
import { UpsertFotoUsuarioComponent } from '../../components/user/upsert-foto/upsert-foto.component';
import { StorageService } from '../../../../services/storage.service';
import { ejecutarUnaVez } from '../../../shared/utils/accion-unica';

@Component({
  selector: 'app-user-page',
  imports: [DatePipe, ChangePasswordComponent, UpsertFotoUsuarioComponent],
  templateUrl: './user-page.html',
  styleUrl: './user-page.css',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class UserPageComponent {
  public authService = inject(AuthService);
  private storageService = inject(StorageService);
  private cdr = inject(ChangeDetectorRef);
  conFoto = signal(false)

  public user = this.authService.getUserStorage();

  /** Los externos cambian su contraseña desde OneSiteEx: la ruta interna devolvería 403 */
  public esExterno = this.authService.esExterno;

  public router = inject(Router);
  formKey = signal(Date.now());
  /** Cambio de contraseña en curso: bloquea los botones para no enviarlo dos veces. */
  guardando = signal(false);

  /** Solo existe para usuarios internos (el modal no se renderiza para externos) */
  @ViewChild('changePasswordModal') modalElementRef?: ElementRef;
  private modalChangePasswordInstance?: bootstrap.Modal;

  @ViewChild('upsertModalFotoUsuario') modalFotoElementRef!: ElementRef;
  private modalUpsertFotoInstance!: bootstrap.Modal;

  constructor() {
    this.actualizarFoto();
  }

  ngAfterViewInit() {
    if (this.modalElementRef) {
      this.modalChangePasswordInstance = new Modal(this.modalElementRef.nativeElement);
    }
    this.modalUpsertFotoInstance = new Modal(this.modalFotoElementRef.nativeElement);
  }

  async changePassword(current: string, newPassword: string) {
    if (this.esExterno()) return;

    const data = {
      current: current,
      newPassword: newPassword,
      userId: this.user.userId
    }
    const resp = await this.authService.changePassword(data)

    if (resp?.success) {
      this.closeModal();
    }
  }

  handlePasswordChange($event: { current: string; new: string; }) {
    if ($event.current && $event.new) {
      ejecutarUnaVez(this.guardando, () => this.changePassword($event.current, $event.new));
    }

    return null
  }

  openModal() {
    if (this.esExterno() || !this.modalElementRef) return;
    if (!this.modalChangePasswordInstance) {
      this.modalChangePasswordInstance = new Modal(this.modalElementRef.nativeElement);
    }
    this.modalChangePasswordInstance.show();
  }

  openModalFoto() {
    this.formKey.set(Date.now());
    if (!this.modalUpsertFotoInstance) {
      this.modalUpsertFotoInstance = new Modal(this.modalFotoElementRef.nativeElement);
    }
    this.modalUpsertFotoInstance.show();
  }

  closeModal() {
    if (this.modalChangePasswordInstance) {
      this.modalChangePasswordInstance.hide();
    }
    if (this.modalUpsertFotoInstance) {
      this.modalUpsertFotoInstance.hide();
    }
  }

  logout() {
    this.authService.logout();
    this.router.navigate(['/fundea/login']);
  }

  async actualizarFoto() {
    if (!this.user?.userId) return;

    // Refresca el snapshot desde el signal (puede ya tener el blob URL tras una subida)
    this.user = this.authService.getUserStorage();

    if (this.user.photoUrl?.startsWith('blob:')) {
      // El componente de subida ya actualizó el signal con el blob URL
      this.conFoto.set(true);
      this.cdr.detectChanges();
      return;
    }

    // Carga inicial: descargar blob URL desde el storage
    const nuevaFotoUrl = await this.storageService.downloadFileAsUrl(this.user.photoUrl);
    if (nuevaFotoUrl) {
      this.conFoto.set(true);
      const updatedUser = { ...this.user, photoUrl: nuevaFotoUrl };
      this.authService.updateUser(updatedUser);
      this.user = this.authService.getUserStorage();
      this.cdr.detectChanges();
    }
  }



}

