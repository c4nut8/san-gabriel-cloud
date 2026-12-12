// Almacenamiento de adjuntos (resultados, imágenes, documentos de prueba).
// En Azure se usa Blob Storage con Identidad Administrada (sin claves en el código).
const fs = require('fs');
const path = require('path');
const config = require('./config');

let cliente;

function iniciar() {
  if (config.storageDriver === 'local') {
    fs.mkdirSync(config.localStoragePath, { recursive: true });
    cliente = {
      async subir(nombre, buffer) {
        const ruta = path.join(config.localStoragePath, nombre);
        fs.mkdirSync(path.dirname(ruta), { recursive: true });
        fs.writeFileSync(ruta, buffer);
      },
      async descargar(nombre) { return fs.createReadStream(path.join(config.localStoragePath, nombre)); },
    };
    return;
  }
  const { BlobServiceClient } = require('@azure/storage-blob');
  const { DefaultAzureCredential } = require('@azure/identity');
  const servicio = new BlobServiceClient(
    `https://${config.storageAccount}.blob.core.windows.net`, new DefaultAzureCredential());
  const contenedor = servicio.getContainerClient(config.storageContainer);
  cliente = {
    async subir(nombre, buffer, contentType) {
      await contenedor.getBlockBlobClient(nombre).uploadData(buffer, {
        blobHTTPHeaders: { blobContentType: contentType },
      });
    },
    async descargar(nombre) {
      const r = await contenedor.getBlobClient(nombre).download();
      return r.readableStreamBody;
    },
  };
}

module.exports = {
  iniciar,
  subir: (...a) => cliente.subir(...a),
  descargar: (...a) => cliente.descargar(...a),
};
