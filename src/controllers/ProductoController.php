<?php

require_once __DIR__ . '/../helpers/AuthorizationHelper.php';
\Idealo\Helpers\AuthorizationHelper::enforce('producto');

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

require_once __DIR__ . '/../models/ProductoModel.php';

use Idealo\Models\ProductoModel;

$action = $_GET['action'] ?? 'listar';

if ($action === 'listar') {
    require_once __DIR__ . '/../view/producto/listar.php';
    exit();
}

if ($action === 'listarProductosAjax') {
    header('Content-Type: application/json; charset=utf-8');

    try {
        $productoModel = new ProductoModel();
        $productos = $productoModel->listarTodos();

        echo json_encode([
            'status' => 'success',
            'productos' => $productos
        ]);
        exit();
    } catch (Throwable $e) {
        error_log('Error en ProductoController::listarProductosAjax: ' . $e->getMessage());
        echo json_encode([
            'status' => 'error',
            'message' => 'No se pudo obtener el listado de productos.'
        ]);
        exit();
    }
}

if ($action === 'guardar' || $action === 'editar') {
    header('Content-Type: application/json; charset=utf-8');

    try {
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            http_response_code(405);
            echo json_encode([
                'status' => 'error',
                'message' => 'Método de solicitud no permitido.'
            ]);
            exit();
        }

        $datos = $_POST;
        $esEdicion = !empty($datos['id_producto']);

        // Aceptar indistintamente 'colores[]' o 'color' desde el formulario
        if (empty($datos['colores']) && isset($datos['color'])) {
            $datos['colores'] = $datos['color'];
        }

        $productoModel = new ProductoModel();
        $resultado = $productoModel->guardar($datos);

        if (!empty($resultado['success'])) {
            $mensaje = $resultado['message'] ?? ($esEdicion
                ? 'Producto actualizado con éxito.'
                : 'Producto registrado con éxito.');

            echo json_encode([
                'status' => 'success',
                'message' => $mensaje
            ]);
            exit();
        }

        echo json_encode([
            'status' => 'error',
            'message' => $resultado['error'] ?? $resultado['message'] ?? 'No se pudo guardar el producto.'
        ]);
        exit();
    } catch (Throwable $e) {
        error_log('Error en ProductoController::guardar: ' . $e->getMessage());
        echo json_encode([
            'status' => 'error',
            'message' => 'Ocurrió un error inesperado al procesar el producto.'
        ]);
        exit();
    }
}

if ($action === 'cambiarEstado') {
    header('Content-Type: application/json; charset=utf-8');

    try {
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            http_response_code(405);
            echo json_encode([
                'status' => 'error',
                'message' => 'Método de solicitud no permitido.'
            ]);
            exit();
        }

        $idProducto = intval($_POST['id_producto'] ?? 0);
        $estado = trim($_POST['status_producto'] ?? '');

        if ($idProducto <= 0) {
            throw new Exception('El ID del producto no es válido.');
        }
        if (!in_array($estado, ['activo', 'inactivo'], true)) {
            throw new Exception('El estado del producto no es válido.');
        }

        $productoModel = new ProductoModel();
        $resultado = $productoModel->getCambiarEstado($idProducto, $estado);

        if (!empty($resultado['success'])) {
            $mensajePorDefecto = $estado === 'activo'
                ? 'Producto reactivado con éxito.'
                : 'Producto inactivado con éxito.';

            echo json_encode([
                'status' => 'success',
                'message' => $resultado['message'] ?? $mensajePorDefecto
            ]);
            exit();
        }

        echo json_encode([
            'status' => 'error',
            'message' => $resultado['error'] ?? $resultado['message'] ?? 'No se pudo cambiar el estado del producto.'
        ]);
        exit();
    } catch (Throwable $e) {
        echo json_encode([
            'status' => 'error',
            'message' => $e->getMessage()
        ]);
        exit();
    }
}

if ($action === 'verificarNombreProducto') {
    header('Content-Type: application/json; charset=utf-8');

    try {
        $nombreProducto = trim($_POST['nombre_producto'] ?? '');
        $idProducto = isset($_POST['id_producto']) && $_POST['id_producto'] !== ''
            ? intval($_POST['id_producto'])
            : null;

        $productoModel = new ProductoModel();
        $existe = method_exists($productoModel, 'existeNombreProducto')
            ? $productoModel->existeNombreProducto($nombreProducto, $idProducto)
            : false;

        echo json_encode([
            'status' => 'success',
            'existe' => $existe
        ]);
        exit();
    } catch (Throwable $e) {
        echo json_encode([
            'status' => 'error',
            'message' => $e->getMessage()
        ]);
        exit();
    }
}

http_response_code(404);
echo json_encode([
    'status' => 'error',
    'message' => 'Acción no encontrada.'
]);
exit();
