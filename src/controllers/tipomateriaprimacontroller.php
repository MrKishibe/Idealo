<?php

require_once __DIR__ . '/../helpers/AuthorizationHelper.php';
\Idealo\Helpers\AuthorizationHelper::enforce('tipomateriaprima');

use Idealo\Models\TipoMateriaPrimaModel;

$rutaVista = __DIR__ . '/../view/tipo_materia_prima/listar.php';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && !empty($_POST)) {
    if (ob_get_length()) ob_clean();
    header('Content-Type: application/json; charset=utf-8');

    $idAccion = isset($_POST['id_accion']) ? intval($_POST['id_accion']) : 0;
    $hasNombre = isset($_POST['nombre']);
    $hasNuevoEstado = isset($_POST['nuevo_estado']);

    if ($idAccion > 0 && $hasNuevoEstado && !$hasNombre) {
        $nuevoEstado = trim($_POST['nuevo_estado']);
        $respuesta = TipoMateriaPrimaModel::getCambiarEstado($idAccion, $nuevoEstado);

        if (isset($respuesta['existoso'])) {
            echo json_encode([
                'success' => true,
                'message' => 'Estado actualizado con éxito.',
                'evento' => 'cambiar_estado',
                'estado' => 'completado'
            ], JSON_UNESCAPED_UNICODE);
        } else {
            echo json_encode([
                'success' => false,
                'message' => $respuesta['error'] ?? "Error al cambiar el estado.",
                'evento' => 'cambiar_estado',
                'estado' => 'error'
            ], JSON_UNESCAPED_UNICODE);
        }
        exit;
    }

    if ($idAccion > 0 && $hasNombre) {
        $nombre = trim($_POST['nombre']);
        $descripcion = trim($_POST['descripcion'] ?? '');
        $nuevoEstado = $hasNuevoEstado ? trim($_POST['nuevo_estado']) : 'Activo';

        $validacion = TipoMateriaPrimaModel::validarDatos($nombre, $descripcion, $nuevoEstado, $idAccion);

        if ($validacion === true) {
            $resultado = TipoMateriaPrimaModel::getActualizarDatos($idAccion);

            if (isset($resultado['existoso'])) {
                echo json_encode([
                    'success' => true,
                    'message' => $resultado['existoso'],
                    'evento' => 'editar',
                    'estado' => 'completado'
                ], JSON_UNESCAPED_UNICODE);
            } else {
                echo json_encode([
                    'success' => false,
                    'message' => $resultado['error'] ?? "Error interno al guardar los cambios.",
                    'evento' => 'editar',
                    'estado' => 'error'
                ], JSON_UNESCAPED_UNICODE);
            }
        } else {
            echo json_encode([
                'success' => false,
                'message' => $validacion['error'],
                'evento' => 'editar',
                'estado' => 'error_validacion'
            ], JSON_UNESCAPED_UNICODE);
        }
        exit;
    }

    // 3. CASO: Registrar nuevo tipo de material (Tiene Nombre pero NO ID de acción)
    if ($hasNombre && $idAccion === 0) {
        $nombre = trim($_POST['nombre']);
        $descripcion = trim($_POST['descripcion'] ?? '');
        $status = 'Activo';

        $validacion = TipoMateriaPrimaModel::validarDatos($nombre, $descripcion, $status);

        if ($validacion === true) {
            $resultado = TipoMateriaPrimaModel::getRegistrarDatos();

            if (isset($resultado['existoso'])) {
                echo json_encode([
                    'success' => true,
                    'message' => 'Material registrado con éxito.',
                    'id' => $resultado['id'] ?? null,
                    'nombre' => $nombre,
                    'descripcion' => $descripcion ?: 'Sin especificaciones',
                    'evento' => 'guardar',
                    'estado' => 'completado'
                ], JSON_UNESCAPED_UNICODE);
            } else {
                echo json_encode([
                    'success' => false,
                    'message' => $resultado['error'] ?? "Error interno al guardar en el sistema.",
                    'evento' => 'guardar',
                    'estado' => 'error'
                ], JSON_UNESCAPED_UNICODE);
            }
        } else {
            echo json_encode([
                'success' => false,
                'message' => $validacion['error'],
                'evento' => 'guardar',
                'estado' => 'error_validacion'
            ], JSON_UNESCAPED_UNICODE);
        }
        exit;
    }

    // Respuesta por defecto si la petición no coincide con ninguna acción válida
    echo json_encode([
        'success' => false,
        'message' => 'Solicitud POST no reconocida o parámetros incompletos.',
        'evento' => 'desconocido',
        'estado' => 'error'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// AJAX: Verificar duplicado en tiempo real
if (isset($_GET["ajax"]) && $_GET["ajax"] === "verificar_duplicado") {
    if (ob_get_length()) ob_clean();
    header('Content-Type: application/json; charset=utf-8');

    $nombre = trim($_GET['nombre'] ?? $_POST['nombre'] ?? '');
    $idExcluirRaw = $_GET['id_accion'] ?? $_POST['id_accion'] ?? null;
    $idExcluir = ($idExcluirRaw !== null && $idExcluirRaw !== '')
        ? filter_var($idExcluirRaw, FILTER_VALIDATE_INT)
        : null;

    if ($nombre === '' || !preg_match(TipoMateriaPrimaModel::$expNombre, $nombre)) {
        echo json_encode([
            'success' => true,
            'duplicado' => false,
            'message' => '',
            'evento' => 'verificar_duplicado',
            'estado' => 'completado'
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    try {
        $duplicado = TipoMateriaPrimaModel::existeNombreDuplicado(
            $nombre,
            ($idExcluir !== false && $idExcluir > 0) ? $idExcluir : null
        );

        echo json_encode([
            'success' => true,
            'duplicado' => $duplicado,
            'message' => $duplicado ? 'El tipo de material ya se encuentra registrado en el sistema.' : '',
            'evento' => 'verificar_duplicado',
            'estado' => 'completado'
        ], JSON_UNESCAPED_UNICODE);
    } catch (\Throwable $error) {
        echo json_encode([
            'success' => false,
            'duplicado' => false,
            'message' => 'No se pudo verificar si el tipo de material ya existe.',
            'evento' => 'verificar_duplicado',
            'estado' => 'error'
        ], JSON_UNESCAPED_UNICODE);
    }
    exit;
}

// AJAX: Listar materiales para DataTables
if (isset($_GET["ajax"]) && $_GET["ajax"] === "listar") {
    if (ob_get_length()) ob_clean();
    header('Content-Type: application/json; charset=utf-8');

    $materiales = TipoMateriaPrimaModel::consultarMateriales();

    if (is_array($materiales) && isset($materiales['error'])) {
        echo json_encode([
            'success' => false,
            'message' => $materiales['error'],
            'evento' => 'listar',
            'estado' => 'error'
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if (!is_array($materiales)) $materiales = [];

    $activos = array_filter($materiales, function($m) { return ($m['status_tipo_materia'] ?? $m['status_tipo_material']) === 'Activo'; });
    $inactivos = array_filter($materiales, function($m) { return ($m['status_tipo_materia'] ?? $m['status_tipo_material']) === 'Inactivo'; });

    echo json_encode([
        'materiales' => array_values($materiales),
        'total' => count($materiales),
        'activos' => count($activos),
        'inactivos' => count($inactivos),
        'evento' => 'listar',
        'estado' => 'completado'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$materiales = TipoMateriaPrimaModel::consultarMateriales();

if (is_array($materiales) && isset($materiales['error'])) {
    die("Error Crítico de Datos: " . htmlspecialchars($materiales['error']));
}

if (!is_array($materiales)) {
    $materiales = array();
}

// VERIFICACIÓN Y CARGA DE LA VISTA
if (!file_exists($rutaVista)) {
    header("HTTP/1.1 404 Not Found");
    die("Error 404: No existe la vista requerida en: <strong>" . htmlspecialchars($rutaVista) . "</strong>");
}

require_once $rutaVista;