-- Repara texto legado guardado como UTF-8 interpretado como Latin-1 o Windows-1252.
-- Se decodifican secuencias válidas individuales para conservar el resto del texto.
CREATE FUNCTION repair_research_utf8(value TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE STRICT
AS $$
DECLARE
  windows_bytes CONSTANT TEXT := U&'\20AC\201A\0192\201E\2026\2020\2021\02C6\2030\0160\2039\0152\017D\2018\2019\201C\201D\2022\2013\2014\02DC\2122\0161\203A\0153\017E\0178';
  latin_bytes CONSTANT TEXT := U&'\0080\0082\0083\0084\0085\0086\0087\0088\0089\008A\008B\008C\008E\0091\0092\0093\0094\0095\0096\0097\0098\0099\009A\009B\009C\009E\009F';
  continuation CONSTANT TEXT := U&'[\0080-\00BF' || windows_bytes || ']';
  pattern CONSTANT TEXT :=
      U&'[\00C2-\00DF]' || continuation
      || U&'|[\00E0-\00EF]' || continuation || '{2}'
      || U&'|[\00F0-\00F4]' || continuation || '{3}';
  previous TEXT := value;
  remaining TEXT;
  repaired TEXT;
  fragment TEXT[];
  first_character INTEGER;
  decoded TEXT;
BEGIN
  -- Cada pasada que modifica el texto lo acorta. Así también se repara la doble codificación.
  LOOP
    remaining := previous;
    repaired := '';
    FOR fragment IN SELECT regexp_matches(previous COLLATE "C", pattern, 'g')
    LOOP
      first_character := strpos(remaining, fragment[1]);
      BEGIN
        decoded := convert_from(convert_to(translate(fragment[1], windows_bytes, latin_bytes), 'LATIN1'), 'UTF8');
        IF decoded ~ U&'[\0080-\009F]' THEN
          decoded := fragment[1];
        END IF;
      EXCEPTION WHEN character_not_in_repertoire OR untranslatable_character THEN
        decoded := fragment[1];
      END;
      repaired := repaired || left(remaining, first_character - 1) || decoded;
      remaining := substr(remaining, first_character + char_length(fragment[1]));
    END LOOP;
    repaired := repaired || remaining;
    IF repaired = previous THEN
      RETURN repaired;
    END IF;
    previous := repaired;
  END LOOP;
END;
$$;

UPDATE submissions
   SET title = repair_research_utf8(title),
       comment = repair_research_utf8(comment),
       final_comment = repair_research_utf8(final_comment),
       document_name = repair_research_utf8(document_name)
 WHERE title IS DISTINCT FROM repair_research_utf8(title)
    OR comment IS DISTINCT FROM repair_research_utf8(comment)
    OR final_comment IS DISTINCT FROM repair_research_utf8(final_comment)
    OR document_name IS DISTINCT FROM repair_research_utf8(document_name);

UPDATE submission_documents
   SET document_name = repair_research_utf8(document_name)
 WHERE document_name IS DISTINCT FROM repair_research_utf8(document_name);

UPDATE research_annexes
   SET document_name = repair_research_utf8(document_name)
 WHERE document_name IS DISTINCT FROM repair_research_utf8(document_name);

UPDATE qualification_cycles
   SET correction_document_name = repair_research_utf8(correction_document_name)
 WHERE correction_document_name IS DISTINCT FROM repair_research_utf8(correction_document_name);

DROP FUNCTION repair_research_utf8(TEXT);
