# Online Store

Aplicación académica de comercio electrónico construida con Next.js. Permite explorar un catálogo tecnológico en Supabase, usar un carrito persistente en soles, autenticar usuarios y consultar pedidos según el rol.

## Tecnologías

- Next.js 16, React 19 y TypeScript
- Tailwind CSS y shadcn/ui
- Supabase Data API y Storage para el catálogo
- Zustand con `localStorage` para el carrito
- Supabase Auth, PostgreSQL y Row Level Security (RLS)
- Vitest

## Requisitos

- Node.js `24.x`
- pnpm `11.2.2`
- Un proyecto de Supabase configurado

## Ejecutar localmente

1. Instala las dependencias:

   ```bash
   pnpm install
   ```

2. Copia `.env.example` como `.env.local` y completa las variables con los valores reales del proyecto de Supabase:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   ```

3. Instala el esquema siguiendo [las instrucciones de la fase 3](docs/03-database-design.md#instalación-manual-en-supabase) y carga las imágenes y los productos según [las instrucciones de la fase 4](docs/04-product-catalog.md#carga-manual-en-supabase). Para utilizar la compra simulada, aplica la migración de precios aceptados y sigue [las instrucciones de la fase 6](docs/06-checkout.md#aplicación-manual-de-la-migración).

4. Inicia el entorno de desarrollo:

   ```bash
   pnpm dev
   ```

## Verificaciones

La emisión y descarga de comprobantes requiere configurar el bucket privado y la variable exclusiva del servidor siguiendo [la fase 7](docs/07-receipts.md#configuración-manual-de-supabase).

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm start
```

El script `pnpm start` conserva `next start`. La ejecución de producción preparada
para Docker utiliza el servidor `standalone` mediante `node server.js`.

## Despliegue en Vercel

No se necesita un archivo `vercel.json`: Vercel detecta Next.js y el archivo `pnpm-lock.yaml` automáticamente.

1. Sube el proyecto a un repositorio Git e impórtalo en Vercel.
2. Conserva el framework **Next.js** y los comandos detectados por defecto. El proceso instalará dependencias con pnpm y ejecutará `pnpm build`.
3. En **Settings → Environment Variables**, crea las siguientes variables tanto para **Production** como para **Preview**:

   ```text
   NEXT_PUBLIC_SUPABASE_URL
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
   SUPABASE_SECRET_KEY
   OPENAI_API_KEY
   OPENAI_MODEL
   ```

   Las dos variables `NEXT_PUBLIC_` usan la URL y clave publicable del mismo proyecto de Supabase y se fijan al compilar. `SUPABASE_SECRET_KEY` y `OPENAI_API_KEY` son privadas, exclusivamente del servidor; nunca les añadas el prefijo `NEXT_PUBLIC_`. Conserva en `OPENAI_MODEL` el modelo habilitado en tu entorno.

4. Después del primer despliegue, en Supabase ve a **Authentication → URL Configuration** y configura la URL del sitio de Vercel. Añade también la siguiente URL de redirección, sustituyendo el dominio por el real:

   ```text
   https://<tu-proyecto>.vercel.app/auth/callback
   ```

   Esto permite confirmar registros por correo y conservar la sesión correctamente en producción.

5. Realiza un nuevo despliegue si cambiaste variables de entorno. Las variables con prefijo `NEXT_PUBLIC_` se incorporan al bundle durante la compilación.

## Comprobación posterior al despliegue

- Navega por catálogo, detalle y carrito sin iniciar sesión.
- Registra una cuenta y confirma el correo si esa opción está habilitada en Supabase.
- Inicia sesión, guarda los datos de entrega y realiza un pago simulado.
- Revisa el pedido en **Mi cuenta**.
- Con una cuenta `admin`, comprueba el panel, los filtros y las transiciones `pending → shipped → delivered`.
- Con una cuenta `customer`, verifica que `/admin` esté bloqueado y que solo pueda ver sus propios pedidos.

## Seguridad

- `.env.local` está excluido de Git; no publiques credenciales reales.
- La clave publicable de Supabase no sustituye las políticas RLS: estas permanecen activas en las tablas.
- La aplicación nunca guarda datos de tarjeta; el pago es únicamente simulado.

## Integración continua

El workflow [ci.yml](.github/workflows/ci.yml) se ejecuta en pushes a `main` y pull requests dirigidas a `main`. Instala las dependencias con `pnpm install --frozen-lockfile` y valida:

```text
pnpm lint
pnpm exec next typegen
pnpm run typecheck
pnpm test
pnpm build
docker build ...
```

Una ejecución fallida debe corregirse antes de integrar el cambio. Vercel puede continuar desplegando desde Git; la protección obligatoria de la rama se configura en GitHub después de subir este workflow.

## Docker y preparación de despliegue

Docker usa Node.js 24, pnpm 11.2.2 y la salida `standalone` de Next.js. Para compilar
con las variables públicas de `.env.local`, sin enviar ese archivo al contexto:

```powershell
pnpm exec node scripts/docker-build.mjs
docker run --detach --name tech-store-local --publish 127.0.0.1:3100:3000 --env-file .env.local tech-store:local
```

Abre [Tech Store local](http://localhost:3100). El contenedor recibe las claves privadas
solo en ejecución. Las variables públicas suministradas al ejecutar deben coincidir
con las utilizadas al construir la imagen; cambiarlas exige reconstruirla.
`supabase/` permanece en disco y se excluye de Git y del contexto Docker.

La [fase 10](docs/10-docker-ci-cd.md) detalla comandos, variables, verificaciones y
la preparación de Vercel como destino provisional. No se ha publicado esta aplicación.
