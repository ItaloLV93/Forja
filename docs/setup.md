# Cómo dejar Forja funcionando en tu celular

## Modo personal (sin cuenta ni servidor)

Si solo la vas a usar tú, no necesitas Supabase: deja `src/config.js` sin datos de conexión, publica la página (paso 1) y salta a la sección 7 para instalarla. Todo se guarda en el teléfono.

- **iPhone (Safari):** **Compartir** > **Añadir a pantalla de inicio** (en algunos iPhone dice **Agregar**) > **Añadir**.
- **Android (Chrome):** menú **⋮** > **Instalar app**.
- **Importante:** los datos viven solo en este teléfono. Si borras los datos del navegador, desinstalas la app o cambias de teléfono, se pierden. Entra a **Perfil > Respaldo** y toca **Exportar mis datos** con frecuencia (por ejemplo cada semana) y guarda el archivo en la nube o envíatelo.
- Las **fotos de progreso no van en el respaldo**: quedan solo en este dispositivo.
- Para recuperar tus datos: **Perfil > Respaldo > Importar respaldo**.

---

Guía paso a paso, sin necesidad de saber programar. Haz los pasos 1 a 6 desde un computador (el archivo `seed.sql` es muy largo para pegarlo bien desde el celular). En cada punto donde dice **"mándale a Claude un pantallazo"**, sácale una foto a la pantalla y envíasela, así revisamos juntos que vas bien.

---

## 1. Cuenta de GitHub y página web de Forja

GitHub es donde vive el código de Forja. Su función "Pages" lo publica como una página web gratis.

1. En el navegador entra a **github.com** y toca **Sign up** (si ya tienes cuenta, toca **Sign in**).
2. Crea la cuenta con tu correo, una contraseña y un nombre de usuario. Anota el usuario, lo vamos a necesitar.
3. Arriba a la derecha toca el **+** y luego **New repository**.
4. En **Repository name** escribe exactamente: `forja`
5. Marca la opción **Public**.
6. Abajo toca el botón verde **Create repository**.
7. Mándale a Claude un pantallazo de esta pantalla. Claude sube los archivos de la app desde ahí.
8. Cuando Claude te diga que ya subió los archivos, entra al repositorio y toca **Settings** (la pestaña con la ruedita).
9. En el menú de la izquierda toca **Pages**.
10. En **Source** elige **Deploy from a branch**. En **Branch** elige **main** y la carpeta **/ (root)**. Toca **Save**.
11. Espera un par de minutos y recarga. Arriba aparece la dirección de tu app, algo como `https://tuusuario.github.io/forja/`. Mándale a Claude un pantallazo de esta pantalla.

---

## 2. Proyecto en Supabase (la base de datos)

Supabase guarda tus comidas y tu perfil.

1. Entra a **supabase.com** y toca **Start your project**. Puedes ingresar con tu cuenta de GitHub.
2. Toca **New project**.
3. Ponle de nombre `forja`.
4. En **Database Password** toca **Generate a password** y guárdala en un lugar seguro.
5. En **Region** elige **South America (São Paulo)**.
6. Toca **Create new project** y espera unos minutos a que termine.
7. En el menú de la izquierda toca **SQL Editor**, y luego **New query**.
8. Abre el archivo `supabase/migrations/001_init.sql` (Claude te lo pasa), copia todo su contenido, pégalo en el editor y toca **Run**. Abajo debe aparecer **Success**.
9. Toca **New query** otra vez. Abre `supabase/seed.sql`, copia todo, pégalo y toca **Run**. Debe aparecer **Success** de nuevo.
10. Mándale a Claude un pantallazo de esta pantalla con el mensaje **Success**.

---

## 3. Ingreso con correo (código de 6 dígitos)

> **Importante:** el correo que trae Supabase de fábrica solo le llega a los miembros del equipo del proyecto (o sea, a ti) y manda unos 2 correos por hora. Para que tu familia o un amigo reciban el código hay que hacer también el paso 3b (correo propio gratis con Brevo). **Mientras no esté listo el 3b, ellos deben entrar con "Continuar con Google"** (paso 4).

1. En Supabase, menú izquierdo: **Authentication**, luego **Providers** (en proyectos nuevos: **Sign In / Providers**).
2. Toca **Email** y revisa que esté activado (**Enable Email provider**).
3. Ahí mismo revisa que **Email OTP Length** diga **6** (es el largo del código). Si dice otra cosa, cámbialo a `6`. Toca **Save**.
4. Menú izquierdo: **Authentication**, luego **Email Templates** (en proyectos nuevos: **Emails**, pestaña **Templates**). Vas a editar **dos** plantillas con el mismo texto: **Magic Link** y **Confirm signup** (a los usuarios nuevos les llega la segunda). Empieza por **Magic Link**.
5. En **Subject** escribe: `Tu código para entrar a Forja`
6. En el cuadro grande **Message body**, borra todo y pega este texto tal cual (incluye el código y el link):

```html
<h2>Entra a Forja</h2>
<p>Tu código de 6 dígitos es:</p>
<h1>{{ .Token }}</h1>
<p>Escríbelo en la app para entrar. Vence en poco tiempo.</p>
<p>También puedes entrar tocando este link: <a href="{{ .ConfirmationURL }}">Entrar a Forja</a></p>
<p>Si no pediste este correo, ignóralo.</p>
```

7. Toca **Save**. Es importante que quede `{{ .Token }}`, que es lo que hace llegar el código.
8. Ahora toca la plantilla **Confirm signup** y repite los pasos 5, 6 y 7 con exactamente el mismo texto.
9. Mándale a Claude un pantallazo de esta pantalla.

---

## 3b. Correo propio gratis con Brevo (para que el código le llegue a cualquiera)

Usamos **Brevo** porque su plan gratis (unos 300 correos al día) permite enviar sin tener un dominio propio: basta con verificar tu correo como remitente. (Resend, la otra opción gratis, exige tener un dominio propio para mandarle a otras personas.)

**En Brevo:**

1. Entra a **brevo.com**, toca **Sign up free** y crea la cuenta (plan **Free**).
2. Arriba a la derecha toca tu nombre, luego **Senders, Domains & Dedicated IPs**, pestaña **Senders**, y toca **Add sender**. Pon de nombre `Forja` y tu correo. Brevo te manda un correo para confirmarlo: ábrelo y confirma. (Si algún día tienes un dominio propio, agrégalo en la pestaña **Domains**: los correos llegan mejor y no caen en spam.)
3. Ve a **Settings**, luego **SMTP & API**, pestaña **SMTP** (dirección directa: `app.brevo.com/settings/keys/smtp`). Toca **Generate a new SMTP key**, ponle de nombre `supabase` y copia la clave (empieza con `xsmtpsib-`). Es secreta: **no** se la mandes a Claude.
4. En esa misma página anota el **Login** (puede ser tu correo o algo como `xxxxxx@smtp-brevo.com`).

**En Supabase:** menú izquierdo **Authentication**, luego **Emails**, pestaña **SMTP Settings** (en proyectos antiguos: **Project Settings**, **Authentication**, **SMTP Settings**).

5. Activa **Enable Custom SMTP**.
6. Completa así:
   - **Sender email address**: el mismo correo que verificaste en Brevo en el paso 2.
   - **Sender name**: `Forja`
   - **Host**: `smtp-relay.brevo.com`
   - **Port number**: `587`
   - **Minimum interval per user** (o **Minimum interval between emails being sent**): deja `60`.
   - **Username**: el **Login** del paso 4.
   - **Password**: la clave SMTP del paso 3.
7. Toca **Save changes**.
8. Menú izquierdo **Authentication**, luego **Rate Limits**: revisa que **Rate limit for sending emails** diga al menos `30` por hora. Toca **Save**.
9. Prueba: en la app, entra con un correo que no sea el tuyo (por ejemplo el de un amigo) y toca **Enviar código**. Si no llega, revisa la carpeta de spam y en Brevo **Transactional**, **Logs**.
10. Mándale a Claude un pantallazo de **SMTP Settings** guardado (sin que se vea la clave).

---

## 4. Ingreso con Google

Para esto hay que crear una "credencial" en Google. Son varios pasos, con calma.

1. Primero, en Supabase: **Authentication**, **Providers**, toca **Google**. Ahí aparece una dirección llamada **Callback URL (for OAuth)**, algo como `https://xxxx.supabase.co/auth/v1/callback`. Cópiala, la necesitas en el paso 8.
2. En otra pestaña entra a **console.cloud.google.com** con tu cuenta de Google.
3. Arriba toca el selector de proyectos, luego **Proyecto nuevo**. Ponle `Forja` y toca **Crear**.
4. Con el proyecto seleccionado, abre el menú (las tres rayas) y entra a **APIs y servicios**, luego **Pantalla de consentimiento de OAuth**. Google está cambiando esta parte: si en vez de eso ves **Google Auth Platform** (Plataforma de autenticación de Google) con un menú **Branding** (Desarrollo de la marca), **Audience** (Público) y **Clients** (Clientes), es lo mismo con otros nombres; si te aparece **Comenzar** (**Get started**), tócalo.
5. Elige tipo de usuario **Externo** y toca **Crear**. Completa el nombre de la app (`Forja`), tu correo de asistencia y tu correo de contacto. Guarda y continúa hasta el final. (En la versión nueva, el nombre y los correos van en **Branding**, y **Externo** se elige en **Audience**.)
6. Si aparece el estado **Pruebas** (**Testing**), agrega tu correo (y el de quien vaya a usar la app) en **Usuarios de prueba** (**Test users**, en **Audience** en la versión nueva). Para que cualquier persona pueda entrar con Google, toca **Publicar app** (**Publish app**, también en **Audience**), confirma, y debe quedar **En producción** (**In production**).
7. Menú izquierdo: **Credenciales**, luego **Crear credenciales**, luego **ID de cliente de OAuth**. (En la versión nueva: **Clients**, luego **Crear cliente** / **Create client**.)
8. En **Tipo de aplicación** elige **Aplicación web**. Más abajo, en **URI de redireccionamiento autorizados**, toca **Agregar URI** y pega la **Callback URL** de Supabase del paso 1. Toca **Crear**.
9. Aparecen el **ID de cliente** y el **Secreto del cliente**. Cópialos.
10. Vuelve a Supabase, a **Authentication**, **Providers**, **Google**. Activa **Enable Sign in with Google**, pega el **Client ID** y el **Client Secret**, y toca **Save**.
11. Mándale a Claude un pantallazo de la pantalla de Supabase con Google activado. **No** le mandes pantallazos del Secreto del cliente.

---

## 5. Pásale a Claude los datos de conexión

1. En Supabase, menú izquierdo, toca la ruedita **Project Settings**, luego **API Keys** (en algunos proyectos dice **API**).
2. Copia el **Project URL** (empieza con `https://` y termina en `.supabase.co`). Si no lo ves ahí, está en **Data API**.
3. Copia la **Publishable key** (empieza con `sb_publishable_...`). Si tu proyecto es más antiguo, copia en su lugar la **anon public** (empieza con `eyJ...`, está en la pestaña **Legacy**).
4. Mándale a Claude esas dos cosas por mensaje.
5. **Nunca** le mandes la **Secret key** (`sb_secret_...`) ni la **service_role**. Son secretas y no se comparten con nadie.

---

## 6. Autorizar la dirección de tu app en Supabase

1. En Supabase: **Authentication**, luego **URL Configuration**.
2. En **Site URL** pega la dirección de tu app (la del paso 1, por ejemplo `https://tuusuario.github.io/forja/`).
3. En **Redirect URLs** toca **Add URL** y pega la misma dirección. Toca **Add URL** otra vez y pega también `https://tuusuario.github.io/forja/**` (con tu usuario, y los dos asteriscos al final). Toca **Save**.
4. Mándale a Claude un pantallazo de esta pantalla.

---

## 7. Instalar Forja en tu celular

Abre la dirección de tu app en el celular y entra con tu cuenta. Después sigue los pasos de tu teléfono. También puedes ir en la app a **Perfil**, tocar **Instalar en tu teléfono** y ahí aparecen estos mismos pasos.

**iPhone (con Safari, no Chrome):**

1. Toca el botón **Compartir** (el cuadrado con una flecha hacia arriba, abajo en la pantalla).
2. Baja y toca **Agregar a pantalla de inicio**.
3. Toca **Agregar** arriba a la derecha.

**Android (con Chrome):**

1. Toca el menú **⋮** (tres puntitos arriba a la derecha).
2. Toca **Instalar app** (o **Agregar a la pantalla principal**).
3. Toca **Instalar**.

Ya debería aparecer el ícono de Forja con tus otras apps. Ábrelo desde ahí. Mándale a Claude un pantallazo de la app abierta.
