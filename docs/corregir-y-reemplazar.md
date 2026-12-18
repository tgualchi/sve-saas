# Corregir y reemplazar un documento en SVE

1. Si el nombre, DNI o nacimiento están mal, corregir primero **Pacientes → ficha**.
2. En **Documentos**, abrir **Corregir y reemplazar** en un documento vigente. El formulario copia el texto del original y muestra la identidad actual de la misma ficha.
3. Revisar el contenido y confirmar **Emitir reemplazo**. La emisión y el cambio de estado del original ocurren en una sola transacción. Cancelar no modifica nada. Tras una interrupción, revisar el listado antes de repetir.
4. **Mostrar anulados y reemplazados** permite ver el original y abrir el reemplazo desde el listado privado. En público, el QR viejo informa «Reemplazado» sin mostrar el nuevo código ni datos clínicos.

## Verificación previa a producción

- Crear y verificar una copia cifrada que incluya fichas y documentos; hacer el ensayo de restauración en un entorno aislado, nunca sobre producción. Separar los PDF guardados fuera de PostgreSQL y verificar su ubicación, si existieran. Un volcado de `public` solo no recupera las cuentas de Supabase Auth ni los objetos de Storage.
- Probar con una ficha ficticia y una cuenta de prueba en un entorno aislado. Comprobar ambos QR, la identidad antigua preservada y el DNI corregido en el nuevo registro. Abrir el original desde otra cuenta sin acceso y comprobar que sigue protegido.
- Aplicar `database/document_replacement.sql` antes de publicar web/API. La migración agrega una columna y una operación protegida, no modifica los documentos existentes. No retirar la migración sin preservar los vínculos si ya hay reemplazos.
- Los archivos de `database/test/` son exclusivamente sintéticos. Orden: fixture, migración de identidad/anulación, migración de reemplazo, aserciones.
