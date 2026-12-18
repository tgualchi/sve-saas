# SVE: corrección de fichas y anulación de duplicados

Esta rama incluye la corrección previa de validación pública. Antes de probarla, aplicar `database/patient_identity_and_document_annulment.sql` **solo en una base de prueba**, con pacientes y documentos ficticios. Después apuntar tanto el frontend como el backend de prueba a esa base. No desplegar esta versión contra una base que no tenga aplicada la migración.

- Pacientes → ficha → Editar datos del paciente. La fecha se guarda como fecha de calendario de Buenos Aires y la edad se calcula, sin un segundo valor que pueda quedar desactualizado.
- Documentos → Anular. La anulación exige confirmación, conserva el registro, no cambia el código y no reescribe un PDF ya entregado. «Mostrar anulados» incluye el registro histórico. La consulta pública indica Anulado.
- Al emitir un documento se guarda el nombre, DNI y fecha de nacimiento de ese momento. Para documentos anteriores, la migración congela la identidad que esté asociada al momento de aplicarla; no reconstruye cómo figuraba en PDFs emitidos anteriormente.

## Verificar con datos ficticios

1. Abrir una ficha propia, corregir nombre, DNI y fecha y comprobar edad, recarga y cancelación.
2. Confirmar que una fecha futura se rechaza y que un segundo profesional no puede editar la ficha.
3. Emitir dos documentos ficticios. Editar la ficha y comprobar que los dos ya emitidos conservan su identidad. Emitir otro y comprobar que toma los datos corregidos.
4. Anular solo uno de los duplicados. Verificar que el documento restante sigue válido, que el anulado consta en el historial y que el QR del anulado nunca devuelve válido.
5. Confirmar que ningún dato clínico aparece en la consulta pública y que el usuario ajeno no puede ver ni anular documentos privados.
