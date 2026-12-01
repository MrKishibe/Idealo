import $ from 'jquery';
import { soloNumerosTeclado, soloLetrasTeclado } from './helpers/validaciones.js';
import { patrones, tiposDocumentoCliente } from './helpers/expresiones.js';
import { lenguajeDataTableEs } from './helpers/datatable-espanol.js';
import { crearMarkupSkeletonDataTable } from './helpers/datatable-skeleton.js';
import { successAlert, errorAlert, confirmDeleteAlert } from './helpers/alerts.js';

if (typeof console !== 'undefined') {
    const originalError = console.error;
    console.error = function (...args) {
        if (typeof args[0] === 'string' && args[0].includes('source map')) {
            return;
        }
        originalError.apply(console, args);
    };
}

const REGEX_TEXTO = patrones.textoCliente;
const REGEX_CORREO = patrones.correoCliente;
const REGEX_TELEFONO = patrones.telefonoCliente;
const TIPOS_DOC_VALIDOS = tiposDocumentoCliente;

function esTipoJuridico(tipoDoc) {
    const t = String(tipoDoc || '').toLowerCase().trim();
    return t === 'juridico' || t === 'jurídico';
}

function obtenerLongitudDocumento(tipoDoc) {
    return esTipoJuridico(tipoDoc) ? 9 : 8;
}

function validarFormatoDocumentoPorTipo(valor, tipoDoc) {
    const longitudEsperada = obtenerLongitudDocumento(tipoDoc);
    const regexExacto = new RegExp(`^\\d{${longitudEsperada}}$`);
    return regexExacto.test(valor);
}

function actualizarVisibilidadApellido($apeInput, esJuridico, limpiarValor = false) {
    if (!$apeInput || !$apeInput.length) return;
    const $contenedor = $apeInput.closest('[class*="col-"], .mb-3, .form-group');

    if (esJuridico) {
        $apeInput.prop('disabled', true);
        if (limpiarValor) $apeInput.val('');
        limpiarEstadoCampo($apeInput);
        if ($contenedor.length) {
            $contenedor.hide();
        } else {
            $apeInput.hide();
        }
    } else {
        $apeInput.prop('disabled', false);
        if ($contenedor.length) {
            $contenedor.show();
        } else {
            $apeInput.show();
        }
    }
}

function actualizarMaxLengthDocumento($docInput, tipoDoc) {
    if (!$docInput || !$docInput.length) return;
    const maxLen = obtenerLongitudDocumento(tipoDoc);
    $docInput.attr('maxlength', maxLen);
}

function mensajeAmigableError(msg, fallback = 'No se pudo completar la operación. Verifique los datos e intente nuevamente.') {
    if (typeof msg !== 'string' || !msg.trim()) return fallback;
    if (msg.includes('SQLSTATE') || msg.includes('PDOException') || msg.includes('for key')) {
        if (msg.includes('correo')) {
            return 'Ese correo electrónico ya se encuentra registrado.';
        }
        return 'Esa cédula o número de documento ya se encuentra registrado.';
    }
    return msg.replace(/^\[Validación\]\s*/i, '');
}

function getClaveCampo($input) {
    return $input.attr('id') || $input.attr('name') || '';
}

function obtenerFeedbackUnico($input) {
    const clave = getClaveCampo($input);
    const selector = clave ? `.campo-feedback[data-campo="${clave}"]` : null;

    let $nodos = selector ? $(selector) : $input.next('.campo-feedback');

    if ($nodos.length > 1) {
        $nodos.slice(1).remove();
        $nodos = $nodos.first();
    }

    let $feedback = $nodos.first();

    if (!$feedback.length) {
        $feedback = $(
            `<div class="campo-feedback invalid-feedback text-danger small mt-1"${clave ? ` data-campo="${clave}"` : ''} style="display:none;"></div>`
        );
        $input.after($feedback);
    } else if (!$feedback.prev().is($input)) {
        $input.after($feedback);
    }

    $input.nextAll('.campo-feedback, .invalid-feedback, .feedback-validación').not($feedback).remove();

    return $feedback;
}

function marcarErrorCampo($input, mensaje) {
    if (!$input || !$input.length) return false;
    const $el = $input.first();
    const $feedback = obtenerFeedbackUnico($el);

    $el.removeClass('is-valid').addClass('is-invalid');
    $feedback.text(mensaje).addClass('d-block').show();
    return false;
}

function marcarValidoCampo($input) {
    if (!$input || !$input.length) return true;
    const $el = $input.first();
    const $feedback = obtenerFeedbackUnico($el);

    $el.removeClass('is-invalid').addClass('is-valid');
    $feedback.text('').removeClass('d-block').hide();
    return true;
}

function limpiarEstadoCampo($input) {
    if (!$input || !$input.length) return;
    $input.each(function () {
        const $el = $(this);
        const clave = getClaveCampo($el);
        $el.removeClass('is-invalid is-valid').removeData('dup-valor dup-mensaje');

        if (clave) {
            const $matches = $(`.campo-feedback[data-campo="${clave}"]`);
            if ($matches.length > 1) {
                $matches.slice(1).remove();
            }
            $matches.first().text('').removeClass('d-block').hide();
        }
        $el.next('.campo-feedback, .invalid-feedback, .feedback-validación').text('').removeClass('d-block').hide();
    });
}

function debounce(fn, delay = 300) {
    let timer;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

function abrirModalBootstrap($modal) {
    if (!$modal || !$modal.length) return;
    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        const instancia = bootstrap.Modal.getOrCreateInstance($modal.get(0));
        instancia.show();
    } else if (typeof $modal.modal === 'function') {
        $modal.modal('show');
    }
}

function cerrarModalBootstrap($modal) {
    if (!$modal || !$modal.length) return;
    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        const instancia = bootstrap.Modal.getInstance($modal.get(0));
        if (instancia) instancia.hide();
    } else if (typeof $modal.modal === 'function') {
        $modal.modal('hide');
    }
}

$(document).ready(function () {
    let verEliminados = false;
    let debeReiniciarModal = false;
    let tokenVerificacion = 0;
    let bloqueandoVerificacion = false;

    const $tablaClientes = $('#tablaClientes');
    const tablaClientesDataTable = $tablaClientes.DataTable({
        ajax: {
            url: 'index.php?url=cliente/listar&ajax=listar',
            method: 'GET',
            dataSrc: function (json) {
                let clientes = [];
                if (json && json.success === false) {
                    console.error("PHP rechazó la consulta explícitamente:", json.message);
                } else if (json && typeof json === 'object' && Array.isArray(json.clientes)) {
                    clientes = json.clientes;
                } else if (Array.isArray(json)) {
                    clientes = json;
                }

                return clientes.filter(function (cliente) {
                    const estadoCliente = String(cliente.status_cliente || '').toLowerCase();
                    const esActivo = estadoCliente === 'activo' || estadoCliente === '1' || parseInt(cliente.estado, 10) === 1;
                    return verEliminados ? !esActivo : esActivo;
                });
            }
        },
        columns: [
            {
                data: 'numero_de_documento',
                type: 'string',
                className: "px-4",
                render: function (data, type, row) {
                    const tipoDoc = row.tipo_de_documento || 'Natural';
                    const numLimpio = data || '';
                    let documentoFormateado = '';

                    if (/^[VvEeJjGgCc]/.test(numLimpio)) {
                        documentoFormateado = String(numLimpio).toUpperCase();
                    } else {
                        const inicial = String(tipoDoc).toLowerCase() === 'extranjero' ? 'E' : (esTipoJuridico(tipoDoc) ? 'J' : 'V');
                        documentoFormateado = `${inicial}-${numLimpio}`;
                    }
                    return `<div class="fw-bold text-dark">${documentoFormateado}</div>`;
                }
            },
            {
                data: 'nombre_razon_social',
                type: 'string',
                className: "px-4",
                render: function (data, type, row) {
                    return `<div class="fw-semibold text-secondary">${data || ''} ${row.apellido || ''}</div>`;
                }
            },
            {
                data: 'telefono',
                type: 'string',
                className: "px-4",
                render: function (data, type, row) {
                    return `
                        <div class="small text-dark"><i class="bi bi-telephone text-muted me-1"></i> ${data || 'N/A'}</div>
                        <div class="small text-muted"><i class="bi bi-envelope text-muted me-1"></i> ${row.correo || 'N/A'}</div>
                    `;
                }
            },
            {
                data: 'status_cliente',
                type: 'string',
                className: "px-4",
                render: function (data, type, row) {
                    const estadoCliente = String(data || '').toLowerCase();
                    const esActivo = estadoCliente === 'activo' || estadoCliente === '1' || parseInt(row.estado, 10) === 1;
                    return esActivo
                        ? '<span class="badge" style="background-color: #198754; color: #ffffff; padding: 6px 12px; border-radius: 6px; font-weight: 500;">Activo</span>'
                        : '<span class="badge" style="background-color: #dc3545; color: #ffffff; padding: 6px 12px; border-radius: 6px; font-weight: 500;">Inactivo</span>';
                }
            },
            {
                data: null,
                className: "px-4 text-center",
                orderable: false,
                searchable: false,
                render: function (data) {
                    const estadoCliente = String(data.status_cliente || '').toLowerCase();
                    const activoReal = estadoCliente === 'activo' || estadoCliente === '1' || parseInt(data.estado, 10) === 1;
                    const clienteJson = JSON.stringify(data).replace(/'/g, "&apos;");

                    let btnAcciones = `<button type="button" class="btn btn-sm btn-outline-primary btn-editar me-1" style="border-radius:8px;" data-cliente='${clienteJson}'><i class="bi bi-pencil-square"></i></button>`;

                    if (activoReal) {
                        btnAcciones += `<button type="button" class="btn btn-sm btn-outline-danger btn-eliminar" style="border-radius:8px;" data-id="${data.id_cliente}" data-nombre="${data.nombre_razon_social}"><i class="bi bi-trash3"></i></button>`;
                    }
                    return btnAcciones;
                }
            }
        ],
        processing: true,
        language: {
            ...lenguajeDataTableEs,
            processing: crearMarkupSkeletonDataTable($tablaClientes.find('thead th').length)
        },
        pageLength: 10,
        responsive: true,
        ordering: true,
        order: [[0, 'asc']],
        dom: '<"row mb-3"<"col-md-6"l><"col-md-6 text-end"f>>rt<"row mt-3"<"col-md-6"i><"col-md-6"p>>'
    });

    window.recargarTablaClientes = function () {
        tablaClientesDataTable.ajax.reload(null, false);
    };

    function limpiarFormularioModal(formId) {
        tokenVerificacion++;
        const $form = $(formId);
        if ($form.length) {
            $form.trigger('reset');
            $form.find('input, select, textarea').each(function () {
                const $campo = $(this);
                $campo.prop('disabled', false);
                limpiarEstadoCampo($campo);
            });
            $form.find('.feedback-validación').remove();

            const $apeInput = $form.find('[name="apellido"]');
            const $docInput = $form.find('[name="numero_de_documento"]');
            actualizarVisibilidadApellido($apeInput, false, true);
            actualizarMaxLengthDocumento($docInput, 'natural');
        }
    }

    function apiGuardarCliente(datosFormulario) {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: 'index.php?url=cliente/listar',
                type: 'POST',
                data: datosFormulario,
                dataType: 'json',
                success: (data) => resolve(data),
                error: (err) => reject(err)
            });
        });
    }

    function apiVerificarDuplicado(numDoc, tipoDoc, correo, idCliente = 0) {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: 'index.php?url=cliente/listar&accion=verificar_duplicado',
                type: 'POST',
                data: {
                    accion: 'verificar_duplicado',
                    numero_de_documento: numDoc,
                    tipo_de_documento: tipoDoc,
                    correo: correo,
                    id_cliente: idCliente
                },
                dataType: 'json',
                success: (data) => resolve(data),
                error: (err) => reject(err)
            });
        });
    }

    function apiInhabilitarCliente(id) {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: `index.php?url=cliente/listar&accion=eliminar&id=${id}`,
                type: 'GET',
                dataType: 'json',
                success: (data) => resolve(data),
                error: (err) => reject(err)
            });
        });
    }

    function validarCampoSincrono(campoNombre, config, esObligatorio = false) {
        const tipoDoc = String($(config.tipoDoc).val() || '').trim();
        const juridico = esTipoJuridico(tipoDoc);

        switch (campoNombre) {
            case 'tipo_de_documento': {
                const $sel = $(config.tipoDoc);
                if (!$sel.length) return true;
                const val = String($sel.val() || '').trim().toLowerCase();
                if (!val || !TIPOS_DOC_VALIDOS.includes(val)) {
                    if (!esObligatorio) {
                        limpiarEstadoCampo($sel);
                        return false;
                    }
                    return marcarErrorCampo($sel, 'Seleccione un tipo de documento.');
                }
                return marcarValidoCampo($sel);
            }

            case 'numero_de_documento': {
                const $input = $(config.input);
                if (!$input.length) return true;
                const valor = String($input.val() || '').trim();
                const longitudEsperada = obtenerLongitudDocumento(tipoDoc);

                if (!valor) {
                    if (!esObligatorio) {
                        limpiarEstadoCampo($input);
                        return false;
                    }
                    return marcarErrorCampo($input, 'El número de documento es obligatorio.');
                }
                if (!validarFormatoDocumentoPorTipo(valor, tipoDoc)) {
                    return marcarErrorCampo(
                        $input,
                        `Documento inválido para tipo ${juridico ? 'Jurídico' : 'Natural/Extranjero'} (debe tener ${longitudEsperada} dígitos).`
                    );
                }

                const dupActual = $input.data('dup-valor');
                const claveActual = `${tipoDoc.toLowerCase()}|${valor.toLowerCase()}`;
                if (dupActual && dupActual === claveActual) {
                    return marcarErrorCampo($input, $input.data('dup-mensaje') || 'Esta cédula o documento ya está registrado.');
                }

                $input.removeData('dup-valor dup-mensaje');
                return marcarValidoCampo($input);
            }

            case 'nombre_razon_social': {
                const $input = $(config.nombre);
                if (!$input.length) return true;
                const valor = String($input.val() || '').trim();

                if (!valor) {
                    if (!esObligatorio) {
                        limpiarEstadoCampo($input);
                        return false;
                    }
                    return marcarErrorCampo($input, 'El nombre o razón social es obligatorio.');
                }
                if (valor.length < 3) {
                    return marcarErrorCampo($input, `Faltan caracteres: mínimo 3 caracteres (actual: ${valor.length}).`);
                }
                if (valor.length > 50) {
                    return marcarErrorCampo($input, 'Máximo 50 caracteres permitidos.');
                }
                if (!REGEX_TEXTO.test(valor)) {
                    return marcarErrorCampo($input, 'Solo se permiten letras, espacios o puntos.');
                }
                return marcarValidoCampo($input);
            }

            case 'apellido': {
                const $apeInput = $(config.apellido);
                if (!$apeInput.length) return true;
                const apeVal = String($apeInput.val() || '').trim();

                if (juridico) {
                    actualizarVisibilidadApellido($apeInput, true, false);
                    return true;
                }

                actualizarVisibilidadApellido($apeInput, false, false);
                if (!apeVal) {
                    if (!esObligatorio) {
                        limpiarEstadoCampo($apeInput);
                        return false;
                    }
                    return marcarErrorCampo($apeInput, 'El apellido es obligatorio para personas naturales o extranjeras.');
                }
                if (apeVal.length < 3) {
                    return marcarErrorCampo($apeInput, `Faltan caracteres: mínimo 3 caracteres (actual: ${apeVal.length}).`);
                }
                if (apeVal.length > 50) {
                    return marcarErrorCampo($apeInput, 'Máximo 50 caracteres permitidos.');
                }
                if (!REGEX_TEXTO.test(apeVal)) {
                    return marcarErrorCampo($apeInput, 'Solo se permiten letras, espacios o puntos.');
                }
                return marcarValidoCampo($apeInput);
            }

            case 'correo': {
                const $input = $(config.correo);
                if (!$input.length) return true;
                const valor = String($input.val() || '').trim();

                if (!valor) {
                    if (!esObligatorio) {
                        limpiarEstadoCampo($input);
                        return false;
                    }
                    return marcarErrorCampo($input, 'El correo electrónico es obligatorio.');
                }
                if (!valor.includes('@')) {
                    return marcarErrorCampo($input, 'El correo electrónico debe incluir el símbolo @.');
                }
                if (!REGEX_CORREO.test(valor)) {
                    return marcarErrorCampo($input, 'Ingrese un correo electrónico válido (ej. usuario@dominio.com).');
                }

                const dupCorreo = $input.data('dup-valor');
                if (dupCorreo && dupCorreo === valor.toLowerCase()) {
                    return marcarErrorCampo($input, $input.data('dup-mensaje') || 'Este correo ya pertenece a otro cliente.');
                }

                $input.removeData('dup-valor dup-mensaje');
                return marcarValidoCampo($input);
            }

            case 'telefono': {
                const $input = $(config.telefono);
                if (!$input.length) return true;
                const telLimpio = String($input.val() || '').trim().replace(/[^0-9]/g, '');

                if (!telLimpio) {
                    if (!esObligatorio) {
                        limpiarEstadoCampo($input);
                        return false;
                    }
                    return marcarErrorCampo($input, 'El teléfono es obligatorio (11 dígitos).');
                }
                if (telLimpio.length < 11) {
                    const faltan = 11 - telLimpio.length;
                    return marcarErrorCampo($input, `Faltan ${faltan} ${faltan === 1 ? 'dígito' : 'dígitos'} (debe tener 11 dígitos).`);
                }
                if (telLimpio.length > 11) {
                    return marcarErrorCampo($input, 'El teléfono debe tener exactamente 11 dígitos.');
                }
                if (!REGEX_TELEFONO.test(telLimpio)) {
                    return marcarErrorCampo($input, 'Prefijo inválido (use 0414, 0424, 0412, 0416, 0422, 0426 o 02 + 7 dígitos).');
                }
                return marcarValidoCampo($input);
            }

            case 'direccion': {
                const $input = $(config.direccion);
                if (!$input.length) return true;
                const valor = String($input.val() || '').trim();

                if (!valor) {
                    if (!esObligatorio) {
                        limpiarEstadoCampo($input);
                        return false;
                    }
                    return marcarErrorCampo($input, 'La dirección es obligatoria (mínimo 5 caracteres).');
                }
                if (valor.length < 5) {
                    const faltan = 5 - valor.length;
                    return marcarErrorCampo($input, `Faltan ${faltan} ${faltan === 1 ? 'carácter' : 'caracteres'} (mínimo 5).`);
                }
                return marcarValidoCampo($input);
            }

            default:
                return true;
        }
    }

    async function verificarDuplicadosEnTiempoReal(config, comprobarSoloCampo = null) {
        if (bloqueandoVerificacion) {
            return { docDuplicado: false, correoDuplicado: false };
        }

        const miToken = ++tokenVerificacion;
        const $doc = $(config.input);
        const $tipo = $(config.tipoDoc);
        const $correo = $(config.correo);
        const idCliente = config.idCliente ? (parseInt($(config.idCliente).val() || '0', 10) || 0) : 0;

        const numDoc = String($doc.val() || '').trim();
        const tipoDoc = String($tipo.val() || '').trim();
        const correo = String($correo.val() || '').trim();

        const docValido = Boolean(numDoc && validarFormatoDocumentoPorTipo(numDoc, tipoDoc) && TIPOS_DOC_VALIDOS.includes(tipoDoc.toLowerCase()));
        const correoValido = Boolean(correo && correo.includes('@') && REGEX_CORREO.test(correo));

        const debeCheckDoc = (!comprobarSoloCampo || comprobarSoloCampo === 'documento') && docValido;
        const debeCheckCorreo = (!comprobarSoloCampo || comprobarSoloCampo === 'correo') && correoValido;

        if (!debeCheckDoc && !debeCheckCorreo) {
            return { docDuplicado: false, correoDuplicado: false };
        }

        try {
            const res = await apiVerificarDuplicado(
                debeCheckDoc ? numDoc : '',
                tipoDoc,
                debeCheckCorreo ? correo : '',
                idCliente
            );

            if (bloqueandoVerificacion || miToken !== tokenVerificacion) {
                return { docDuplicado: false, correoDuplicado: false };
            }

            let docDuplicado = false;
            let correoDuplicado = false;

            if (debeCheckDoc) {
                const isDocDup = Boolean(res && (res.documento_duplicado || res.duplicado_documento || (res.duplicado && res.campo === 'documento')));
                if (isDocDup) {
                    docDuplicado = true;
                    const msgDoc = mensajeAmigableError(
                        res.mensaje_documento || res.mensaje,
                        'Esta cédula o número de documento ya está registrado.'
                    );
                    $doc.data('dup-valor', `${tipoDoc.toLowerCase()}|${numDoc.toLowerCase()}`);
                    $doc.data('dup-mensaje', msgDoc);
                    marcarErrorCampo($doc, msgDoc);
                } else {
                    $doc.removeData('dup-valor dup-mensaje');
                    marcarValidoCampo($doc);
                }
            }

            if (debeCheckCorreo) {
                const isCorreoDup = Boolean(res && (res.correo_duplicado || res.duplicado_correo || (res.duplicado && res.campo === 'correo')));
                if (isCorreoDup) {
                    correoDuplicado = true;
                    const msgCorreo = mensajeAmigableError(
                        res.mensaje_correo || res.mensaje,
                        'Este correo electrónico ya pertenece a otro cliente.'
                    );
                    $correo.data('dup-valor', correo.toLowerCase());
                    $correo.data('dup-mensaje', msgCorreo);
                    marcarErrorCampo($correo, msgCorreo);
                } else {
                    $correo.removeData('dup-valor dup-mensaje');
                    marcarValidoCampo($correo);
                }
            }

            return { docDuplicado, correoDuplicado };
        } catch (e) {
            return { docDuplicado: false, correoDuplicado: false };
        }
    }

    function vincularValidacionTiempoReal(config) {
        const checkDupDebounced = debounce((campo) => {
            if (!bloqueandoVerificacion) {
                verificarDuplicadosEnTiempoReal(config, campo);
            }
        }, 300);

        $(config.input).on('input', function () {
            if (bloqueandoVerificacion) return;
            if (validarCampoSincrono('numero_de_documento', config, false)) {
                checkDupDebounced('documento');
            }
        }).on('blur', function () {
            if (bloqueandoVerificacion) return;
            if (validarCampoSincrono('numero_de_documento', config, true)) {
                checkDupDebounced('documento');
            }
        });

        $(config.tipoDoc).on('change', function () {
            if (bloqueandoVerificacion) return;

            const tipoDoc = String($(this).val() || '').trim();
            const juridico = esTipoJuridico(tipoDoc);
            const $apeInput = $(config.apellido);
            const $docInput = $(config.input);

            actualizarMaxLengthDocumento($docInput, tipoDoc);
            actualizarVisibilidadApellido($apeInput, juridico, juridico);
            validarCampoSincrono('tipo_de_documento', config, false);

            const valorDocActual = String($docInput.val() || '').trim();
            if (valorDocActual.length > 0) {
                if (validarCampoSincrono('numero_de_documento', config, false)) {
                    checkDupDebounced('documento');
                }
            } else {
                limpiarEstadoCampo($docInput);
            }
        });

        $(config.nombre).on('input', function () {
            if (bloqueandoVerificacion) return;
            validarCampoSincrono('nombre_razon_social', config, false);
        }).on('blur', function () {
            if (bloqueandoVerificacion) return;
            validarCampoSincrono('nombre_razon_social', config, true);
        });

        $(config.apellido).on('input', function () {
            if (bloqueandoVerificacion) return;
            validarCampoSincrono('apellido', config, false);
        }).on('blur', function () {
            if (bloqueandoVerificacion) return;
            validarCampoSincrono('apellido', config, true);
        });

        $(config.correo).on('input', function () {
            if (bloqueandoVerificacion) return;
            if (validarCampoSincrono('correo', config, false)) {
                checkDupDebounced('correo');
            }
        }).on('blur', function () {
            if (bloqueandoVerificacion) return;
            if (validarCampoSincrono('correo', config, true)) {
                checkDupDebounced('correo');
            }
        });

        $(config.telefono).on('input', function () {
            if (bloqueandoVerificacion) return;
            validarCampoSincrono('telefono', config, false);
        }).on('blur', function () {
            if (bloqueandoVerificacion) return;
            validarCampoSincrono('telefono', config, true);
        });

        $(config.direccion).on('input', function () {
            if (bloqueandoVerificacion) return;
            validarCampoSincrono('direccion', config, false);
        }).on('blur', function () {
            if (bloqueandoVerificacion) return;
            validarCampoSincrono('direccion', config, true);
        });
    }

    const configsFormularios = {
        registro: {
            input: '#numero_de_documento',
            tipoDoc: '#tipo_de_documento',
            nombre: '#nombre_razon_social',
            apellido: '#apellido',
            correo: '#correo',
            telefono: '#telefono',
            direccion: '#direccion',
            idCliente: null
        },
        editarActivo: {
            input: '#edit_numero_de_documento',
            tipoDoc: '#edit_tipo_de_documento',
            nombre: '#edit_nombre_razon_social',
            apellido: '#edit_apellido',
            correo: '#edit_correo',
            telefono: '#edit_telefono',
            direccion: '#edit_direccion',
            idCliente: '#edit_id_cliente'
        },
        editarInactivo: {
            input: '#edit_inactivo_numero_de_documento',
            tipoDoc: '#edit_inactivo_tipo_de_documento',
            nombre: '#edit_inactivo_nombre_razon_social',
            apellido: '#edit_inactivo_apellido',
            correo: '#edit_inactivo_correo',
            telefono: '#edit_inactivo_telefono',
            direccion: '#edit_inactivo_direccion',
            idCliente: '#edit_inactivo_id_cliente'
        }
    };

    vincularValidacionTiempoReal(configsFormularios.registro);
    vincularValidacionTiempoReal(configsFormularios.editarActivo);
    vincularValidacionTiempoReal(configsFormularios.editarInactivo);

    actualizarMaxLengthDocumento($('#numero_de_documento'), $('#tipo_de_documento').val());
    actualizarVisibilidadApellido($('#apellido'), esTipoJuridico($('#tipo_de_documento').val()), false);

    async function validarFormularioCompleto(config, esEdicion = false) {
        if (esEdicion && config.idCliente) {
            const idVal = parseInt($(config.idCliente).val() || '0', 10);
            if (!idVal || idVal <= 0) {
                await errorAlert('Seguridad', 'Identificador de cliente inválido.');
                return false;
            }
        }

        const okTipo = validarCampoSincrono('tipo_de_documento', config, true);
        const okDoc = validarCampoSincrono('numero_de_documento', config, true);
        const okNom = validarCampoSincrono('nombre_razon_social', config, true);
        const okApe = validarCampoSincrono('apellido', config, true);
        const okCor = validarCampoSincrono('correo', config, true);
        const okTel = validarCampoSincrono('telefono', config, true);
        const okDir = validarCampoSincrono('direccion', config, true);

        if (!okTipo || !okDoc || !okNom || !okApe || !okCor || !okTel || !okDir) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return false;
        }

        const { docDuplicado, correoDuplicado } = await verificarDuplicadosEnTiempoReal(config);
        if (docDuplicado || correoDuplicado) {
            await errorAlert(
                'Registro Duplicado',
                docDuplicado
                    ? 'La cédula o documento ya se encuentra registrado en el sistema.'
                    : 'El correo electrónico ya pertenece a otro cliente.'
            );
            return false;
        }

        return true;
    }

    $("#nombre_razon_social, #apellido, #edit_nombre_razon_social, #edit_apellido, #edit_inactivo_nombre_razon_social, #edit_inactivo_apellido").on("keydown", soloLetrasTeclado);
    $("#numero_de_documento, #telefono, #edit_numero_de_documento, #edit_telefono, #edit_inactivo_numero_de_documento, #edit_inactivo_telefono").on("keydown", soloNumerosTeclado);

    function configurarModalJQuery(selectorModal, selectorFoco) {
        const $modal = $(selectorModal);
        if (!$modal.length) return;

        $modal.on('shown.bs.modal', function () {
            if (!selectorFoco) return;
            $(this).find(selectorFoco).trigger('focus');
        });

        $modal.on('hide.bs.modal', function () {
            tokenVerificacion++;
            $(document.activeElement).trigger('blur');
        });
    }

    configurarModalJQuery('#modalRegistrarCliente', null);
    configurarModalJQuery('#modalEditarCliente', '#edit_nombre_razon_social');
    configurarModalJQuery('#modalEditarClienteInactivo', '#edit_inactivo_nombre_razon_social');

    $(document).on('click', '#modalRegistrarCliente .btn-cancelar-modal', function () {
        debeReiniciarModal = true;
        tokenVerificacion++;
        cerrarModalBootstrap($('#modalRegistrarCliente'));
    });

    $('#modalRegistrarCliente').on('hidden.bs.modal', function () {
        if (debeReiniciarModal) {
            limpiarFormularioModal('#formRegistrarCliente');
            debeReiniciarModal = false;
        }
    });

    $('#modalEditarCliente').on('hidden.bs.modal', function () {
        limpiarFormularioModal('#formEditarCliente');
    });

    $('#modalEditarClienteInactivo').on('hidden.bs.modal', function () {
        limpiarFormularioModal('#formEditarClienteInactivo');
    });

    $('#btnAlternarEstado').on('click', function () {
        verEliminados = !verEliminados;
        const $btn = $(this);

        if (verEliminados) {
            $btn.attr('data-vista', 'eliminados').removeClass('btn-outline-secondary').addClass('btn-secondary');
            $('#txtBotonEstado').text('Ver Activos');
            $('#iconoEstado').removeClass('bi-eye-slash-fill').addClass('bi-eye-fill');
            $('#tituloVista').text('Clientes Inhabilitados');
        } else {
            $btn.attr('data-vista', 'activos').removeClass('btn-secondary').addClass('btn-outline-secondary');
            $('#txtBotonEstado').text('Ver Inhabilitados');
            $('#iconoEstado').removeClass('bi-eye-fill').addClass('bi-eye-slash-fill');
            $('#tituloVista').text('Gestión de Clientes');
        }

        tablaClientesDataTable.ajax.reload(null, false);
    });

    $("#formRegistrarCliente").on("submit", async function (e) {
        e.preventDefault();
        const $form = $(this);

        const valido = await validarFormularioCompleto(configsFormularios.registro, false);
        if (!valido) return;

        bloqueandoVerificacion = true;
        tokenVerificacion++;

        try {
            const datosEnviados = $form.serialize();
            const data = await apiGuardarCliente(datosEnviados);
            if (data.success) {
                limpiarFormularioModal('#formRegistrarCliente');
                debeReiniciarModal = false;
                cerrarModalBootstrap($('#modalRegistrarCliente'));
                window.recargarTablaClientes();
                await successAlert('Guardado', mensajeAmigableError(data.message, 'Cliente registrado con éxito.'));
            } else {
                const msg = mensajeAmigableError(data.message);
                if (msg.toLowerCase().includes('documento') || msg.toLowerCase().includes('cédula')) {
                    marcarErrorCampo($('#numero_de_documento'), msg);
                } else if (msg.toLowerCase().includes('correo')) {
                    marcarErrorCampo($('#correo'), msg);
                }
                await errorAlert('Error de Validación', msg);
            }
        } catch (err) {
            await errorAlert('Error', 'Error interno o de comunicación con el servidor.');
        } finally {
            bloqueandoVerificacion = false;
            tokenVerificacion++;
        }
    });

    $('#tablaClientes tbody').on('click', '.btn-editar', function () {
        const data = $(this).data('cliente');
        if (!data) return;

        const idCliente = data.id_cliente || data.id;
        if (!idCliente) return;

        const estadoCliente = String(data.status_cliente || '').toLowerCase();
        const esInactivo = estadoCliente === 'inactivo' || estadoCliente === '0' || parseInt(data.estado, 10) === 0;
        const juridico = esTipoJuridico(data.tipo_de_documento);

        if (esInactivo) {
            $('#edit_inactivo_id_cliente').val(idCliente);
            $('#edit_inactivo_tipo_de_documento').val(data.tipo_de_documento);
            $('#edit_inactivo_numero_de_documento').val(data.numero_de_documento);
            $('#edit_inactivo_telefono').val(data.telefono);
            $('#edit_inactivo_nombre_razon_social').val(data.nombre_razon_social);
            $('#edit_inactivo_apellido').val(juridico ? '' : data.apellido);
            $('#edit_inactivo_direccion').val(data.direccion);
            $('#edit_inactivo_correo').val(data.correo);
            $('#edit_inactivo_status_cliente').val('inactivo');

            actualizarMaxLengthDocumento($('#edit_inactivo_numero_de_documento'), data.tipo_de_documento);
            actualizarVisibilidadApellido($('#edit_inactivo_apellido'), juridico, juridico);

            limpiarEstadoCampo($('#formEditarClienteInactivo').find('input, select, textarea'));
            abrirModalBootstrap($('#modalEditarClienteInactivo'));
        } else {
            $('#edit_id_cliente').val(idCliente);
            $('#edit_tipo_de_documento').val(data.tipo_de_documento);
            $('#edit_numero_de_documento').val(data.numero_de_documento);
            $('#edit_telefono').val(data.telefono);
            $('#edit_nombre_razon_social').val(data.nombre_razon_social);
            $('#edit_apellido').val(juridico ? '' : data.apellido);
            $('#edit_direccion').val(data.direccion);
            $('#edit_correo').val(data.correo);

            actualizarMaxLengthDocumento($('#edit_numero_de_documento'), data.tipo_de_documento);
            actualizarVisibilidadApellido($('#edit_apellido'), juridico, juridico);

            limpiarEstadoCampo($('#formEditarCliente').find('input, select, textarea'));
            abrirModalBootstrap($('#modalEditarCliente'));
        }
    });

    $("#formEditarCliente").on("submit", async function (e) {
        e.preventDefault();
        const $form = $(this);

        const valido = await validarFormularioCompleto(configsFormularios.editarActivo, true);
        if (!valido) return;

        bloqueandoVerificacion = true;
        tokenVerificacion++;

        try {
            const datosModificados = $form.serialize();
            const response = await apiGuardarCliente(datosModificados);
            if (response.success) {
                limpiarFormularioModal('#formEditarCliente');
                cerrarModalBootstrap($('#modalEditarCliente'));
                window.recargarTablaClientes();
                await successAlert('Actualizado', mensajeAmigableError(response.message, 'Cliente actualizado con éxito.'));
            } else {
                const msg = mensajeAmigableError(response.message);
                if (msg.toLowerCase().includes('documento') || msg.toLowerCase().includes('cédula')) {
                    marcarErrorCampo($('#edit_numero_de_documento'), msg);
                } else if (msg.toLowerCase().includes('correo')) {
                    marcarErrorCampo($('#edit_correo'), msg);
                }
                await errorAlert('Error', msg);
            }
        } catch (err) {
            await errorAlert('Error', 'Error interno o de comunicación con el servidor.');
        } finally {
            bloqueandoVerificacion = false;
            tokenVerificacion++;
        }
    });

    $("#formEditarClienteInactivo").on("submit", async function (e) {
        e.preventDefault();
        const $form = $(this);

        const valido = await validarFormularioCompleto(configsFormularios.editarInactivo, true);
        if (!valido) return;

        bloqueandoVerificacion = true;
        tokenVerificacion++;

        try {
            const datosModificados = $form.serialize();
            const response = await apiGuardarCliente(datosModificados);
            if (response.success) {
                limpiarFormularioModal('#formEditarClienteInactivo');
                cerrarModalBootstrap($('#modalEditarClienteInactivo'));
                window.recargarTablaClientes();
                await successAlert('Actualizado', mensajeAmigableError(response.message, 'Cliente actualizado con éxito.'));
            } else {
                const msg = mensajeAmigableError(response.message);
                if (msg.toLowerCase().includes('documento') || msg.toLowerCase().includes('cédula')) {
                    marcarErrorCampo($('#edit_inactivo_numero_de_documento'), msg);
                } else if (msg.toLowerCase().includes('correo')) {
                    marcarErrorCampo($('#edit_inactivo_correo'), msg);
                }
                await errorAlert('Error', msg);
            }
        } catch (err) {
            await errorAlert('Error', 'Error interno o de comunicación con el servidor.');
        } finally {
            bloqueandoVerificacion = false;
            tokenVerificacion++;
        }
    });

    $('#tablaClientes tbody').on('click', '.btn-eliminar', async function () {
        const id = $(this).data('id');

        confirmDeleteAlert(async () => {
            try {
                const data = await apiInhabilitarCliente(id);
                if (data.success) {
                    await successAlert('Inhabilitado', mensajeAmigableError(data.message, 'Cliente inhabilitado correctamente.'));
                    window.recargarTablaClientes();
                } else {
                    await errorAlert('Error', mensajeAmigableError(data.message));
                }
            } catch (err) {
                await errorAlert('Error', 'Error al procesar la inhabilitación.');
            }
        });
    });
});