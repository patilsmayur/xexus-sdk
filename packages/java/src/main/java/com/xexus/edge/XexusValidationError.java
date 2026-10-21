package com.xexus.edge;

public class XexusValidationError extends RuntimeException {
    private final String code;

    public XexusValidationError(String message, String code) {
        super("[Xexus Package Validation] " + message);
        this.code = code;
    }

    public String getCode() {
        return this.code;
    }
}
