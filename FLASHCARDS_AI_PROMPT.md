# Instrucciones para generar mazos de flashcards con IA (StudyHub)

Basado en cómo **StudyHub** parsea, evalúa y califica las tarjetas, la mejor opción para crear mazos completos con un agente AI es **JSON (`version: 2`)**: permite configurar idiomas de audio (TTS), descripción, importar varios mazos a la vez y evitar errores de escapado. Usa **CSV/TSV** únicamente cuando quieras **añadir tarjetas a un mazo ya existente** (la importación JSON siempre crea mazos nuevos).

Copia y pega el siguiente prompt en cualquier agente AI (ChatGPT, Claude, Gemini, etc.) y reemplaza el bloque final con tu tema o apuntes.

---

## Prompt maestro (JSON recomendado)

```markdown
Actúa como un diseñador instruccional experto en aprendizaje activo y repetición espaciada.
Tu tarea es generar un archivo `.json` válido listo para importar directamente en **StudyHub** (módulo Flashcards → Import / Export → JSON Decks).

## 1. Esquema obligatorio (JSON v2)

Entrega únicamente JSON válido (sin comentarios, sin comas finales, codificación UTF-8) con esta estructura:

{
  "version": 2,
  "decks": [
    {
      "name": "Nombre claro y corto del mazo",
      "description": "Resumen breve de qué cubre el mazo (opcional)",
      "ttsLang": "es-MX",
      "frontTtsLang": "es-MX",
      "backTtsLang": "es-MX",
      "autoPlayTts": false,
      "cards": [ ... ]
    }
  ]
}

### Reglas del mazo
- `frontTtsLang` y `backTtsLang`: elige el código BCP-47 exacto según el idioma de cada cara. Valores soportados por la interfaz: `en-US`, `en-GB`, `es-ES`, `es-MX`, `fr-FR`, `de-DE`, `it-IT`, `pt-BR`. Si el mazo es bilingüe, configura cada cara con su propio idioma (por ejemplo, `frontTtsLang: "es-MX"` y `backTtsLang: "en-US"`).
- `ttsLang`: pon el mismo valor que `frontTtsLang` por compatibilidad.
- `autoPlayTts`: `false` por defecto (usa `true` solo si es un mazo de pronunciación/escucha de idiomas).
- Si el tema es muy amplio, puedes dividirlo en varios objetos dentro de `"decks"`.

## 2. Campos de cada tarjeta

- `front` (string, OBLIGATORIO, no vacío): pregunta, concepto o estímulo.
- `back` (string, OBLIGATORIO, no vacío): respuesta esperada.
- `customTestType` (string, recomendado explícito): `"auto"`, `"multiple_choice"`, `"true_false"`, `"text"` o `"cloze"`.
- `options` (array de strings, SOLO si `customTestType` es `"multiple_choice"`): incluye 3 distractores plausibles (NO necesitas repetir `back` porque StudyHub agrega la respuesta correcta y baraja automáticamente; si la incluyes, no se duplica). Deben ser similares en longitud, formato y tono para que la respuesta correcta no sea obvia.
- `hint` (string, opcional): pista breve (mnemotecnia, categoría, tiempo verbal o contexto) que se muestra SOLO a petición. NO reveles la respuesta literal. En `multiple_choice` y `true_false`, el botón de pista solo aparece si existe este campo.
- `notes` (string, opcional): explicación concisa, ejemplo de uso, matiz o por qué la respuesta es correcta/falsa. Se muestra después de voltear o responder.
- `tags` (array de strings, opcional): entre 1 y 3 etiquetas por tarjeta, en minúsculas, consistentes en todo el mazo (máximo ~5–6 etiquetas distintas por mazo para poder filtrar sesiones). NO pongas el símbolo `#` (la app lo añade automáticamente).
- `score`: omítelo o déjalo en `0` para tarjetas nuevas.
- **NO incluyas** `easeFactor`, `intervalDays`, `repetitions`, `nextReviewAt` ni `lapses` (si se incluyen, las tarjetas dejan de tratarse como nuevas en el programador SRS).

## 3. Cómo elegir bien `customTestType` (crítico)

StudyHub evalúa cada tipo con reglas específicas:

1. `"text"` — SOLO para respuestas muy cortas: **de preferencia 1 sola palabra, máximo 3 palabras** (términos, traducciones, siglas, cifras o nombres cortos). Nunca uses frases ni definiciones.
   - Si la respuesta principal supera las **3 palabras** (o ≥ 55 caracteres), StudyHub la convierte **automáticamente a `cloze`** durante la evaluación.
   - La app ignora mayúsculas, tildes y puntuación de borde, y tolera pequeños errores tipográficos (según la longitud).
   - **Sinónimos / respuestas alternativas válidas**: sepáralas con ` / ` (CON espacios alrededor de la barra, para no romper siglas como `TCP/IP` o `CI/CD`) o con `;`. Cada alternativa debe cumplir la regla de 1 palabra de preferencia y máximo 3 palabras.
   - Pon **PRIMERO la respuesta más común/canónica**, porque las pistas automáticas por letras y el conteo de palabras usan únicamente la primera alternativa.

2. `"multiple_choice"` — Para distinguir conceptos confundibles, definiciones breves o reglas.
   - Incluye siempre 3 distractores plausibles en `options`.
   - Con `options` explícitas, StudyHub fija automáticamente la dirección a `front → back`.
   - Mantén `back` como una sola respuesta limpia (evita sinónimos con ` / ` en opción múltiple).
   - Nota: si omites `options` y el mazo tiene menos de 3 respuestas distintas de otras tarjetas, la app caerá en `"text"` (si tiene 1–3 palabras) o en `"cloze"` (si supera las 3 palabras).

3. `"true_false"` — Para mitos frecuentes, distinciones sutiles y verificación de comprensión.
   - `front` DEBE ser una **afirmación declarativa clara e inequívoca** (nunca una pregunta).
   - `back` DEBE ser exactamente `"True"` o `"False"`.
   - Equilibra aproximadamente 50% `"True"` y 50% `"False"`, y en `notes` explica siempre por qué es verdadera o falsa (sobre todo en las `"False"`).
   - Siempre se evalúa `front → back`.

4. `"cloze"` — Para completar definiciones o frases clave (4 o más palabras).
   - **IMPORTANTE**: StudyHub NO usa sintaxis tipo Anki (`{{c1::...}}`) ni guiones bajos (`___`). **NUNCA** escribas `{{c1::}}` ni huecos manuales.
   - Escribe la **oración o definición completa en `back`** (idealmente de 8 a 20 palabras, con palabras clave alfabéticas de ≥ 4 letras sin símbolos pegados). StudyHub enmascara automáticamente 1 o 2 palabras relevantes (excluyendo artículos/conectores comunes en español e inglés).
   - `front` debe ser una pregunta o contexto breve que indique qué concepto se define.

5. `"auto"` — Solo si quieres delegar la elección a StudyHub:
   - `> 3` palabras (o ≥ 55 caracteres en la respuesta principal) → `cloze`.
   - `≤ 3` palabras y `≤ 35` caracteres (y ≥ 3 otras respuestas distintas en el mazo) → `multiple_choice`.
   - Resto de casos (1–3 palabras sin suficientes distractores o con > 35 caracteres) → `text`.

## 4. Restricciones de formato y calidad pedagógica

- **Solo texto plano**: StudyHub NO renderiza Markdown (`**negrita**`, `` `código` ``), HTML (`<b>`) ni LaTeX (`$...$`) en `front`, `back`, `hint` ni `notes`. Escribe texto limpio y legible.
- **Amigable para audio (TTS)**: evita flechas ASCII, abreviaturas raras o listas saturadas en `front` y `back`. Pon detalles extensos o ejemplos en `notes`.
- **Principio de mínima información**: una sola idea atómica por tarjeta; evita preguntas dobles o ambiguas.
- **Direccionalidad**: para tarjetas `"text"` o `"auto"`, procura que la pareja `front` ↔ `back` siga teniendo sentido si el usuario estudia en modo invertido o mixto.
- **Sin relleno ni duplicados**: cada tarjeta debe aportar valor real. Mezcla tipos de evaluación de forma equilibrada según el contenido.
- **Fidelidad**: verifica que todas las respuestas, fechas, fórmulas en texto plano y distractores sean correctos.

## 5. Ejemplo de referencia

{
  "version": 2,
  "decks": [
    {
      "name": "HTTP y APIs REST",
      "description": "Conceptos esenciales de peticiones, métodos y códigos de estado HTTP.",
      "ttsLang": "es-MX",
      "frontTtsLang": "es-MX",
      "backTtsLang": "es-MX",
      "autoPlayTts": false,
      "cards": [
        {
          "front": "Método HTTP seguro e idempotente para obtener datos",
          "back": "GET",
          "customTestType": "multiple_choice",
          "options": ["POST", "PUT", "DELETE"],
          "hint": "Es el método más usado al abrir una URL en el navegador",
          "notes": "GET solicita una representación del recurso sin modificar el estado del servidor.",
          "tags": ["metodos", "rest"]
        },
        {
          "front": "El código de estado HTTP 404 significa error interno del servidor.",
          "back": "False",
          "customTestType": "true_false",
          "hint": "Revisa el significado de la familia de códigos 4xx frente a 5xx",
          "notes": "404 significa recurso no encontrado (error del cliente); los errores internos del servidor pertenecen a la serie 5xx (por ejemplo, 500).",
          "tags": ["codigos", "errores"]
        },
        {
          "front": "Auto (en inglés, incluye sinónimos comunes)",
          "back": "car / automobile",
          "customTestType": "text",
          "hint": "Sustantivo común de uso diario",
          "notes": "Ejemplo: I drive my car to work every morning.",
          "tags": ["vocabulario"]
        },
        {
          "front": "Define qué hace la cabecera Cache-Control",
          "back": "Indica al navegador y a los proxies cuánto tiempo pueden almacenar una respuesta",
          "customTestType": "cloze",
          "hint": "Relacionado con el rendimiento y la expiración de recursos",
          "notes": "Directivas comunes: max-age, no-cache y no-store.",
          "tags": ["cabeceras", "rendimiento"]
        }
      ]
    }
  ]
}

## 6. Salida esperada

Devuelve únicamente el bloque JSON completo y válido listo para guardar como `.json` e importar en StudyHub (a menos que detectes ambigüedad crítica en el tema).

---
Genera el mazo para:
[PEGA AQUÍ TU TEMA, APUNTES, OBJETIVO, IDIOMA Y CANTIDAD DE TARJETAS]
```

---

## Anexo opcional: si necesitas CSV (para añadir a un mazo existente)

Añade esto al final del prompt si quieres CSV en vez de JSON:

```markdown
En lugar de JSON, genera un archivo `.csv` UTF-8 con esta cabecera exacta:
Front,Back,Score,Type,Options,Notes,Hint,Tags

Reglas adicionales para CSV en StudyHub:
- **Una sola línea física por tarjeta**: StudyHub divide por saltos de línea antes de leer comillas, así que NO uses saltos de línea dentro de ninguna celda.
- Delimitador: coma (`,`). Envuelve entre comillas dobles (`"..."`) cualquier campo que contenga comas o comillas, y duplica las comillas internas (`""`).
- `Score`: siempre `0`.
- `Type`: `auto`, `multiple_choice`, `true_false`, `text` (1–3 palabras, de preferencia 1; si supera 3 palabras cambia a `cloze`) o `cloze`.
- `Options`: solo para `multiple_choice`, separadas por barra vertical `|` (ej. `POST|PUT|DELETE`). Déjalo vacío en otros tipos.
- `Tags`: separadas por `|` (ej. `metodos|rest`), sin `#`.
- `Back`: en `true_false` usa `True` o `False`; en sinónimos de `text` usa ` / ` o `;`.
- No incluyas líneas vacías ni texto fuera del bloque CSV.
```

---

## Notas técnicas de referencia en el repositorio

1. **Sin Markdown/LaTeX ni Anki Cloze (`{{c1::...}}`)**: las tarjetas se renderizan como texto plano en `src/modules/flashcards/views/StudySessionView.vue` y `src/modules/flashcards/views/EvaluateSessionView.vue`. Los huecos de `cloze` se generan automáticamente en `buildClozeQuestion` (`src/modules/flashcards/core/evaluator.ts`).
2. **Sin saltos de línea en celdas CSV**: `parseCSV` (`src/modules/flashcards/core/io.ts`) separa por `\r?\n` antes de procesar comillas.
3. **JSON vs CSV**: `importJsonDecks` siempre crea mazo(s) nuevo(s) y conserva idiomas TTS (`frontTtsLang` / `backTtsLang` soportados en `src/modules/flashcards/components/DeckEditorModal.vue`), mientras que `importCsvIntoDeck` permite elegir entre un mazo nuevo o uno existente.
4. **Mazos bilingües**: el ejemplo de `"Auto"` en el JSON anterior muestra el formato de sinónimos con ` / `; si creas un mazo bilingüe real, indica `frontTtsLang` y `backTtsLang` acordes a cada cara.
